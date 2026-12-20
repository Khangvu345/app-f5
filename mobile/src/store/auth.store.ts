import { create } from 'zustand';

import { useGiftsStore } from '@/features/gifts/store/gifts.store';
import { useRecipientsStore } from '@/features/recipients/store/recipients.store';
import { authApi } from '@/services/api/auth.api';
import {
  isBearerRejection,
  setSessionHandlers,
  type SessionCredentials,
} from '@/services/api/client';
import { requestGoogleIdToken } from '@/services/google-sign-in';
import {
  accountKey,
  linkGuestProfile,
  openAccountProfile,
  openGuestProfile,
} from '@/services/storage/local-storage';
import type { LocalProfile } from '@/services/storage/local-storage';
import { sessionStorage } from '@/services/storage/session-storage';
import type {
  AuthResponse,
  LoginPayload,
  RegisterPayload,
  StoredSession,
  User,
} from '@/types/auth';
import { ApiError, toApiError } from '@/utils/api-error';
import { tokenExpiry } from '@/utils/token-expiry';

type AuthStatus = 'loading' | 'authenticated' | 'guest' | 'locked' | 'error';
/** 'user': người dùng tự đăng xuất hoặc xóa tài khoản. 'expired': phiên hết hạn hoặc bị thu hồi. */
export type SignOutReason = 'user' | 'expired';
interface AuthState {
  status: AuthStatus;
  user: User | null;
  profile: LocalProfile | null;
  pendingLink: boolean;
  /** Lý do vừa đóng phiên, gửi cùng lúc với trạng thái cuối (guest/locked). Hook reset onboarding đọc rồi xóa. */
  signOutReason?: SignOutReason;
  hydrate: () => Promise<void>;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  googleLogin: () => Promise<boolean>;
  retryLink: () => Promise<void>;
  checkExpiry: () => Promise<void>;
  getSessionIdentity: () => number | undefined;
  updateUser: (user: User, expectedProfile: LocalProfile) => Promise<void>;
  endDeletedSession: (expectedOwner: string) => Promise<void>;
  logout: () => Promise<void>;
}

interface SessionSnapshot {
  session: StoredSession;
  credentials: SessionCredentials;
}

// A cancelled account picker must stay distinct from an invalid (even null) HTTP response.
const CANCELLED = Symbol('cancelled');
let generation = 0;
let revision = 0;
let isAuthenticating = false;
let shouldClearSession = false;
let storageQueue: Promise<void> = Promise.resolve();
let expiryTimer: ReturnType<typeof setTimeout> | undefined;

function withStorage<T>(action: () => Promise<T>): Promise<T> {
  const result = storageQueue.then(action);
  storageQueue = result.then(
    () => {},
    () => {},
  );
  return result;
}

function readSession(current: number): Promise<SessionSnapshot | null> {
  return withStorage(async () => {
    if (current !== generation || shouldClearSession) return null;
    const session = await sessionStorage.get();
    if (!session || current !== generation) return null;
    return {
      session,
      credentials: {
        generation: current,
        revision,
        userId: session.user.id,
        accessToken: session.accessToken,
      },
    };
  });
}

function persistCredentials(session: StoredSession | null, current: number): Promise<void> {
  return withStorage(async () => {
    if (current !== generation) return;
    if (session) await sessionStorage.set(session);
    else await sessionStorage.clear();
    revision++;
  });
}

function updateSession(
  current: number,
  userId: string,
  change: (session: StoredSession) => StoredSession,
  rotatesCredentials = false,
): Promise<StoredSession | null> {
  return withStorage(async () => {
    if (current !== generation) return null;
    const session = await sessionStorage.get();
    if (current !== generation || session?.user.id !== userId) return null;
    const updated = change(session);
    await sessionStorage.set(updated);
    if (rotatesCredentials) revision++;
    return updated;
  });
}

function sameAccount(a: User, b: User) {
  return a.id === b.id && a.email?.trim().toLowerCase() === b.email?.trim().toLowerCase();
}

function responseCredentials(response: AuthResponse) {
  const jwtExpiry = typeof response?.accessToken === 'string' && tokenExpiry(response.accessToken);
  const now = Date.now();
  if (
    !jwtExpiry ||
    jwtExpiry <= now ||
    typeof response.user?.id !== 'string' ||
    !/^\d+$/.test(response.user.id) ||
    (response.user.email !== null && typeof response.user.email !== 'string') ||
    (response.user.role !== undefined && !['USER', 'ADMIN'].includes(response.user.role)) ||
    !Number.isFinite(response.expiresIn) ||
    response.expiresIn <= 0 ||
    response.tokenType !== 'Bearer' ||
    typeof response.refreshToken !== 'string' ||
    !response.refreshToken.trim()
  ) {
    throw new ApiError(
      'Phiên đăng nhập không hợp lệ. Vui lòng thử lại.',
      undefined,
      'INVALID_SESSION_RESPONSE',
    );
  }
  return {
    accessToken: response.accessToken,
    refreshToken: response.refreshToken,
    expiresAt: Math.min(jwtExpiry, now + response.expiresIn * 1000),
    user: response.user,
  };
}

export const useAuthStore = create<AuthState>((set, get) => {
  let hydration: Promise<void> | undefined;
  let refreshFlight:
    | {
        credentials: SessionCredentials;
        rotated: Promise<StoredSession>;
        applied: Promise<SessionCredentials | null>;
      }
    | undefined;

  const scheduleExpiry = (session: StoredSession) => {
    if (expiryTimer) clearTimeout(expiryTimer);
    const delay = Math.max(0, session.expiresAt - Date.now());
    expiryTimer = setTimeout(
      () =>
        void get()
          .checkExpiry()
          .catch(() => {}),
      Math.min(delay, 2147483647),
    );
  };

  const closeSession = async (
    current: number,
    isAdmin = get().user?.role === 'ADMIN',
    reason: SignOutReason = 'expired',
  ) => {
    if (current !== generation) return;
    const next = ++generation;
    shouldClearSession = true;
    if (expiryTimer) clearTimeout(expiryTimer);
    set({ status: 'loading', user: null, profile: null, pendingLink: false });
    try {
      await persistCredentials(null, next);
      if (next !== generation) return;
      shouldClearSession = false;
      if (isAdmin) {
        set({
          status: 'locked',
          user: null,
          profile: null,
          pendingLink: false,
          signOutReason: reason,
        });
        return;
      }
      const profile = await openGuestProfile();
      if (next === generation) {
        set({ status: 'guest', user: null, profile, pendingLink: false, signOutReason: reason });
      }
    } catch (error) {
      if (next === generation) set({ status: 'error', user: null, profile: null });
      throw error;
    }
  };

  const invalidate = async (credentials: SessionCredentials) => {
    const snapshot = await readSession(credentials.generation);
    if (
      snapshot?.credentials.revision === credentials.revision &&
      revision === credentials.revision
    ) {
      await closeSession(credentials.generation, snapshot.session.user.role === 'ADMIN');
    }
  };

  const rotate = async (session: StoredSession): Promise<StoredSession> => {
    if (!session.refreshToken) {
      throw new ApiError('Phiên đã hết hạn. Vui lòng đăng nhập lại.', 401, 'INVALID_REFRESH_TOKEN');
    }
    const updated = responseCredentials(await authApi.refresh(session.refreshToken));
    if (!sameAccount(updated.user, session.user) || updated.refreshToken === session.refreshToken) {
      throw new ApiError(
        'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.',
        undefined,
        'INVALID_SESSION_RESPONSE',
      );
    }
    return { ...session, ...updated };
  };

  const refresh = async (credentials: SessionCredentials): Promise<SessionCredentials | null> => {
    const current = credentials.generation;
    const snapshot = await readSession(current);
    if (!snapshot || current !== generation) return null;
    if (snapshot.credentials.revision !== revision) return refresh(credentials);
    if (snapshot.credentials.revision !== credentials.revision) {
      return snapshot.session.expiresAt > Date.now() ? snapshot.credentials : null;
    }

    if (
      refreshFlight?.credentials.generation === current &&
      refreshFlight.credentials.revision === credentials.revision
    ) {
      return refreshFlight.applied;
    }
    const rotated = rotate(snapshot.session);
    const applied = rotated.then(
      async ({ accessToken, refreshToken, expiresAt, user }) => {
        // Khi đổi vai trò, yêu cầu đăng nhập lại để tác vụ đang chạy không dùng quyền mới.
        if ((user.role ?? 'USER') !== (snapshot.session.user.role ?? 'USER')) {
          await invalidate(credentials);
          return null;
        }
        const updated = await updateSession(
          current,
          credentials.userId,
          (latest) => ({
            ...latest,
            accessToken,
            refreshToken,
            expiresAt,
            user: { ...latest.user, ...user },
          }),
          true,
        );
        if (!updated || current !== generation) return null;
        if (get().status === 'authenticated') set({ user: updated.user });
        scheduleExpiry(updated);
        return { ...credentials, revision, accessToken };
      },
      async (error: unknown) => {
        if (current !== generation) return null;
        const failure = toApiError(error);
        if (
          failure.code === 'INVALID_REFRESH_TOKEN' ||
          failure.code === 'INVALID_SESSION_RESPONSE'
        ) {
          await invalidate(credentials);
          return null;
        }
        throw error;
      },
    );
    const flight = { credentials, rotated, applied };
    refreshFlight = flight;
    try {
      return await applied;
    } finally {
      if (refreshFlight === flight) refreshFlight = undefined;
    }
  };

  const usableSession = async (snapshot: SessionSnapshot) => {
    if (snapshot.session.expiresAt > Date.now()) return snapshot;
    try {
      const updated = await refresh(snapshot.credentials);
      return updated ? readSession(updated.generation) : null;
    } catch (error) {
      const failure = toApiError(error);
      if (failure.code !== 'NETWORK_ERROR' && !failure.status) throw error;
      // Keep the secure refresh credential and try it again next time the app is active.
      return null;
    }
  };

  const finishLink = async (session: StoredSession, current: number) => {
    if (!session.pendingSource) throw new Error('Missing source profile');
    const profile = await linkGuestProfile(session.user.id, session.pendingSource, {
      email: session.user.email,
      isRegistration: session.pendingRegistration === true,
    });
    const snapshot = await readSession(current);
    if (!snapshot || !(await usableSession(snapshot)) || current !== generation) return;
    const linked = await updateSession(current, session.user.id, (latest) => ({
      ...latest,
      pendingLink: false,
      pendingRegistration: false,
      pendingSource: null,
    }));
    if (!linked || current !== generation) return;
    set({ status: 'authenticated', user: linked.user, profile, pendingLink: false });
    scheduleExpiry(linked);
  };

  const accept = async (
    response: AuthResponse,
    source: LocalProfile | null,
    isRegistration: boolean,
  ) => {
    const credentials = responseCredentials(response);
    const isAdmin = credentials.user.role === 'ADMIN';
    const pendingSource = isAdmin ? null : (source ?? (await openGuestProfile()));
    const current = ++generation;
    const session: StoredSession = {
      ...credentials,
      pendingLink: !isAdmin,
      pendingRegistration: !isAdmin && isRegistration,
      pendingSource,
    };
    await persistCredentials(session, current);
    if (current !== generation) return;
    scheduleExpiry(session);
    if (isAdmin) {
      set({ status: 'authenticated', user: session.user, profile: null, pendingLink: false });
      return;
    }
    set({ status: 'guest', user: null, profile: pendingSource, pendingLink: true });
    try {
      await finishLink(session, current);
    } catch {
      throw new ApiError(
        'Đăng nhập thành công nhưng chưa nhập được dữ liệu trên máy. Vui lòng thử lại.',
        undefined,
        'LOCAL_LINK_FAILED',
      );
    }
  };

  const authenticate = async (
    request: () => Promise<AuthResponse | typeof CANCELLED>,
    isRegistration = false,
  ) => {
    if (isAuthenticating || !['guest', 'locked'].includes(get().status) || get().pendingLink) {
      throw new ApiError('Vui lòng hoàn tất lần đăng nhập trước.');
    }
    const source = get().profile;
    if (source && source.serverUserId !== null) throw new ApiError('Không tìm thấy hồ sơ khách.');
    isAuthenticating = true;
    const current = generation;
    try {
      const response = await request();
      if (response !== CANCELLED && current === generation) {
        await accept(response, source, isRegistration);
      }
    } finally {
      isAuthenticating = false;
    }
  };

  const revoke = async (session: StoredSession) => {
    if (!session.refreshToken) return;
    try {
      if (session.expiresAt > Date.now()) {
        try {
          await authApi.logout(session.accessToken, session.refreshToken);
          return;
        } catch (error) {
          if (!isBearerRejection(toApiError(error))) throw error;
        }
      }
      const updated = await rotate(session);
      if (updated.refreshToken) await authApi.logout(updated.accessToken, updated.refreshToken);
    } catch (error) {
      const failure = toApiError(error);
      if (failure.code === 'INVALID_REFRESH_TOKEN') return;
      throw new ApiError(
        'Đã đăng xuất trên thiết bị. Chưa xác nhận thu hồi phiên trên máy chủ.',
        failure.status,
        'SERVER_LOGOUT_UNCONFIRMED',
      );
    }
  };

  setSessionHandlers({
    currentGeneration: () => generation,
    credentials: async () =>
      get().status === 'locked' ? null : ((await readSession(generation))?.credentials ?? null),
    refresh,
    invalidate,
  });

  const restoreSession = async () => {
    const current = generation;
    if (shouldClearSession) {
      await persistCredentials(null, current);
      if (current !== generation) return;
      shouldClearSession = false;
    }
    const stored = await readSession(current);
    if (current !== generation) return;
    const showGuest = async (pendingLink = false) => {
      if (current !== generation) return;
      const guest = await openGuestProfile();
      if (current === generation) set({ status: 'guest', user: null, profile: guest, pendingLink });
    };
    if (!stored) return showGuest();
    if (stored.session.expiresAt <= Date.now()) {
      set({ status: 'loading', user: null, profile: null, pendingLink: false });
    }
    const snapshot = await usableSession(stored);
    if (current !== generation) return;
    if (stored.session.user.role === 'ADMIN') {
      if (!snapshot) {
        set({ status: 'locked', user: null, profile: null, pendingLink: false });
        return;
      }
      const session = snapshot.session;
      if (session.pendingLink || session.pendingSource) {
        await updateSession(current, session.user.id, (latest) => ({
          ...latest,
          pendingLink: false,
          pendingSource: null,
        }));
      }
      if (current !== generation) return;
      set({ status: 'authenticated', user: session.user, profile: null, pendingLink: false });
      scheduleExpiry(session);
      return;
    }
    if (!snapshot || current !== generation) return showGuest(stored.session.pendingLink);

    let user: User | undefined;
    try {
      user = await authApi.me(snapshot.session.user.id, current);
      if (current !== generation) return;
      if (!sameAccount(user, snapshot.session.user)) {
        await invalidate((await readSession(current))?.credentials ?? snapshot.credentials);
        return;
      }
      if (user.role === 'ADMIN') {
        await invalidate((await readSession(current))?.credentials ?? snapshot.credentials);
        return;
      }
    } catch (error) {
      if (current !== generation) return;
      const failure = toApiError(error);
      if (
        isBearerRejection(failure) ||
        (failure.status === 401 && failure.code === 'ACCOUNT_INACTIVE')
      ) {
        await invalidate(snapshot.credentials);
        return;
      }
    }
    if (user) {
      const accountUser = user;
      await updateSession(current, accountUser.id, (session) => ({
        ...session,
        user: accountUser,
      }));
    }

    const latest = await readSession(current);
    const usable = latest && (await usableSession(latest));
    if (!usable || current !== generation) return showGuest(snapshot.session.pendingLink);
    if (usable.session.pendingLink) {
      await showGuest(true);
      scheduleExpiry(usable.session);
      try {
        await finishLink(usable.session, current);
      } catch {
        /* Retry remains available. */
      }
      return;
    }
    const profile = await openAccountProfile(usable.session.user.id, usable.session.user.email);
    const finalSnapshot = await readSession(current);
    const finalSession = finalSnapshot && (await usableSession(finalSnapshot));
    if (!finalSession || current !== generation) return showGuest();
    set({
      status: 'authenticated',
      user: finalSession.session.user,
      profile,
      pendingLink: false,
    });
    scheduleExpiry(finalSession.session);
  };

  return {
    status: 'loading',
    user: null,
    profile: null,
    pendingLink: false,
    hydrate: async () => {
      hydration ??= restoreSession().finally(() => {
        hydration = undefined;
      });
      await hydration;
    },
    login: async (payload) => authenticate(() => authApi.login(payload)),
    register: async (payload) => authenticate(() => authApi.register(payload), true),
    googleLogin: async () => {
      const current = generation;
      await authenticate(async () => {
        const idToken = await requestGoogleIdToken();
        if (!idToken || current !== generation) return CANCELLED;
        return authApi.google(idToken);
      });
      return get().status === 'authenticated';
    },
    retryLink: async () => {
      const current = generation;
      const snapshot = await readSession(current);
      if (!snapshot?.session.pendingLink) {
        throw new ApiError('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
      }
      const usable = await usableSession(snapshot);
      if (!usable || current !== generation) {
        throw new ApiError('Không thể mở phiên đăng nhập. Vui lòng thử lại.');
      }
      try {
        await finishLink(usable.session, current);
      } catch {
        throw new ApiError(
          'Chưa nhập được dữ liệu trên máy. Vui lòng thử lại.',
          undefined,
          'LOCAL_LINK_FAILED',
        );
      }
    },
    checkExpiry: async () => {
      const current = generation;
      if (shouldClearSession || isAuthenticating) return;
      if (hydration) return hydration;
      try {
        const snapshot = await readSession(current);
        if (current !== generation) return;
        if (!snapshot && get().status === 'authenticated') await closeSession(current);
        else if (snapshot && snapshot.session.expiresAt <= Date.now()) {
          await get().hydrate();
        } else if (snapshot) {
          scheduleExpiry(snapshot.session);
        }
      } catch (error) {
        if (current === generation) set({ status: 'error', user: null, profile: null });
        throw error;
      }
    },
    getSessionIdentity: () => (get().status === 'authenticated' ? generation : undefined),
    updateUser: async (user, expectedProfile) => {
      const current = generation;
      const { profile, user: currentUser } = get();
      if (
        !currentUser ||
        !sameAccount(currentUser, user) ||
        profile?.serverUserId !== expectedProfile.serverUserId ||
        profile?.dbName !== expectedProfile.dbName
      ) {
        return;
      }
      const updated = await updateSession(current, user.id, (session) => ({ ...session, user }));
      if (updated && current === generation && get().status === 'authenticated') {
        set({ user: updated.user });
      }
    },
    endDeletedSession: async (expectedOwner) => {
      const current = generation;
      const snapshot = await readSession(current);
      const user = snapshot?.session.user;
      const owner =
        user && expectedOwner.includes(':') ? await accountKey(user.id, user.email) : user?.id;
      if (shouldClearSession || owner === expectedOwner) {
        await closeSession(current, undefined, 'user');
      }
    },
    logout: async () => {
      const current = generation;
      const pending = refreshFlight?.credentials.generation === current ? refreshFlight : undefined;
      const stored = withStorage(() => sessionStorage.get());
      const closing = closeSession(current, undefined, 'user');
      const revoking = async () => {
        const session = await stored;
        if (!session?.refreshToken) return;
        if (pending) {
          const rotated = await pending.rotated.catch(() => null);
          if (rotated?.user.id === session.user.id) {
            await revoke(rotated);
            return;
          }
        }
        await revoke(session);
      };
      await Promise.all([closing, revoking()]);
    },
  };
});

// Clear lists before the next profile renders and invalidate unfinished reads.
useAuthStore.subscribe(({ profile }, previous) => {
  if (profile === previous.profile) return;
  useRecipientsStore.getState().reset();
  useGiftsStore.getState().reset();
});
