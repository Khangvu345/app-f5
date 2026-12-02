import { create } from 'zustand';

import { authApi } from '@/services/api/auth.api';
import { setSessionHandlers, type SessionCredentials } from '@/services/api/client';
import {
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

type AuthStatus = 'loading' | 'authenticated' | 'guest' | 'error';
interface AuthState {
  status: AuthStatus;
  user: User | null;
  profile: LocalProfile | null;
  pendingLink: boolean;
  hydrate: () => Promise<void>;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  providerLogin: (provider: 'google' | 'apple', idToken: string, nonce?: string) => Promise<void>;
  retryLink: () => Promise<void>;
  checkExpiry: () => Promise<void>;
  updateSessionUser: (user: User) => Promise<void>;
  clearSession: (expectedUserId?: string) => Promise<void>;
  logout: () => Promise<void>;
}

interface SessionSnapshot {
  session: StoredSession;
  credentials: SessionCredentials;
}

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

function responseCredentials(response: AuthResponse) {
  const jwtExpiry = tokenExpiry(response.accessToken);
  const now = Date.now();
  if (
    !jwtExpiry ||
    jwtExpiry <= now ||
    !/^\d+$/.test(response.user.id) ||
    !Number.isFinite(response.expiresIn) ||
    response.expiresIn <= 0 ||
    (response.tokenType !== undefined && response.tokenType !== 'Bearer') ||
    (response.refreshToken !== undefined &&
      (typeof response.refreshToken !== 'string' || !response.refreshToken.trim()))
  ) {
    throw new ApiError('Phiên đăng nhập không hợp lệ. Vui lòng thử lại.');
  }
  return {
    accessToken: response.accessToken,
    refreshToken: response.refreshToken,
    expiresAt: Math.min(jwtExpiry, now + response.expiresIn * 1000),
    user: response.user,
  };
}

export const useAuthStore = create<AuthState>((set, get) => {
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

  const closeSession = async (current: number) => {
    if (current !== generation) return;
    const next = ++generation;
    shouldClearSession = true;
    if (expiryTimer) clearTimeout(expiryTimer);
    set({ status: 'loading', user: null, profile: null, pendingLink: false });
    try {
      await persistCredentials(null, next);
      if (next !== generation) return;
      shouldClearSession = false;
      const profile = await openGuestProfile();
      if (next === generation) {
        set({ status: 'guest', user: null, profile, pendingLink: false });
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
      await closeSession(credentials.generation);
    }
  };

  const rotate = async (session: StoredSession): Promise<StoredSession> => {
    if (!session.refreshToken) throw new ApiError('Phiên đã hết hạn. Vui lòng đăng nhập lại.', 401);
    const updated = responseCredentials(await authApi.refresh(session.refreshToken));
    if (
      updated.user.id !== session.user.id ||
      !updated.refreshToken ||
      updated.refreshToken === session.refreshToken
    ) {
      throw new ApiError('Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.', 401);
    }
    return { ...session, ...updated };
  };

  const refresh = async (credentials: SessionCredentials): Promise<SessionCredentials | null> => {
    const current = credentials.generation;
    const snapshot = await readSession(current);
    if (!snapshot || current !== generation) return null;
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
      async ({ accessToken, refreshToken, expiresAt }) => {
        const updated = await updateSession(
          current,
          credentials.userId,
          (latest) => ({ ...latest, accessToken, refreshToken, expiresAt }),
          true,
        );
        if (!updated || current !== generation) return null;
        scheduleExpiry(updated);
        return { ...credentials, revision, accessToken };
      },
      async (error: unknown) => {
        if (current !== generation) return null;
        if (toApiError(error).status === 401) {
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
    const updated = await refresh(snapshot.credentials);
    return updated ? readSession(updated.generation) : null;
  };

  const finishLink = async (session: StoredSession, current: number) => {
    if (!session.pendingSource) throw new Error('Missing source profile');
    const profile = await linkGuestProfile(session.user.id, session.pendingSource);
    const snapshot = await readSession(current);
    if (!snapshot || !(await usableSession(snapshot)) || current !== generation) return;
    const linked = await updateSession(current, session.user.id, (latest) => ({
      ...latest,
      pendingLink: false,
      pendingSource: null,
    }));
    if (!linked || current !== generation) return;
    set({ status: 'authenticated', user: linked.user, profile, pendingLink: false });
    scheduleExpiry(linked);
  };

  const accept = async (response: AuthResponse) => {
    const credentials = responseCredentials(response);
    const source = get().profile;
    if (!source || source.serverUserId !== null) throw new ApiError('Không tìm thấy hồ sơ khách.');
    const current = ++generation;
    const session: StoredSession = { ...credentials, pendingLink: true, pendingSource: source };
    await persistCredentials(session, current);
    if (current !== generation) return;
    set({ pendingLink: true });
    scheduleExpiry(session);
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

  const authenticate = async (request: () => Promise<AuthResponse>) => {
    if (isAuthenticating || get().status !== 'guest' || get().pendingLink) {
      throw new ApiError('Vui lòng hoàn tất lần đăng nhập trước.');
    }
    isAuthenticating = true;
    const current = generation;
    try {
      const response = await request();
      if (current !== generation) return;
      await accept(response);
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
          if (toApiError(error).status !== 401) return;
        }
      }
      const updated = await rotate(session);
      if (updated.refreshToken) await authApi.logout(updated.accessToken, updated.refreshToken);
    } catch {
      // Offline logout still closes the local profile and discards its credentials.
    }
  };

  setSessionHandlers({
    credentials: async () => (await readSession(generation))?.credentials ?? null,
    refresh,
    invalidate,
  });

  return {
    status: 'loading',
    user: null,
    profile: null,
    pendingLink: false,
    hydrate: async () => {
      const current = generation;
      if (shouldClearSession) {
        await persistCredentials(null, current);
        if (current !== generation) return;
        shouldClearSession = false;
      }
      const guest = await openGuestProfile();
      const stored = await readSession(current);
      if (current !== generation) return;
      if (!stored) {
        set({ status: 'guest', user: null, profile: guest, pendingLink: false });
        return;
      }
      const snapshot = await usableSession(stored);
      if (!snapshot || current !== generation) return;
      set({
        status: 'guest',
        profile: guest,
        user: null,
        pendingLink: snapshot.session.pendingLink,
      });

      let user: User | undefined;
      try {
        user = await authApi.me(snapshot.session.user.id);
        if (current !== generation) return;
        if (user.id !== snapshot.session.user.id) {
          await invalidate((await readSession(current))?.credentials ?? snapshot.credentials);
          return;
        }
      } catch (error) {
        if (current !== generation) return;
        if (toApiError(error).status === 401) {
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
      if (!usable || current !== generation) return;
      if (usable.session.pendingLink) {
        scheduleExpiry(usable.session);
        try {
          await finishLink(usable.session, current);
        } catch {
          /* Retry remains available. */
        }
        return;
      }
      const profile = await openAccountProfile(usable.session.user.id);
      const finalSnapshot = await readSession(current);
      const finalSession = finalSnapshot && (await usableSession(finalSnapshot));
      if (!finalSession || current !== generation) return;
      set({
        status: 'authenticated',
        user: finalSession.session.user,
        profile,
        pendingLink: false,
      });
      scheduleExpiry(finalSession.session);
    },
    login: async (payload) => authenticate(() => authApi.login(payload)),
    register: async (payload) => authenticate(() => authApi.register(payload)),
    providerLogin: async (provider, idToken, nonce) =>
      authenticate(() => authApi.provider(provider, idToken, nonce)),
    retryLink: async () => {
      const current = generation;
      const snapshot = await readSession(current);
      if (!snapshot?.session.pendingLink) {
        throw new ApiError('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
      }
      const usable = await usableSession(snapshot);
      if (!usable || current !== generation) return;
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
      if (shouldClearSession) return;
      try {
        const snapshot = await readSession(current);
        if (current !== generation) return;
        if (!snapshot && get().status === 'authenticated') await closeSession(current);
        else if (snapshot) {
          const usable = await usableSession(snapshot);
          if (usable && current === generation) scheduleExpiry(usable.session);
        }
      } catch (error) {
        if (current === generation) set({ status: 'error', user: null, profile: null });
        throw error;
      }
    },
    updateSessionUser: async (user) => {
      const current = generation;
      if (get().user?.id !== user.id) return;
      const updated = await updateSession(current, user.id, (session) => ({ ...session, user }));
      if (updated && current === generation) set({ user: updated.user });
    },
    clearSession: async (expectedUserId) => {
      const current = generation;
      if (expectedUserId) {
        const snapshot = await readSession(current);
        if (snapshot?.session.user.id !== expectedUserId) return;
      }
      await closeSession(current);
    },
    logout: async () => {
      const current = generation;
      const pending = refreshFlight?.credentials.generation === current ? refreshFlight : undefined;
      const stored = withStorage(() => sessionStorage.get());
      const closing = closeSession(current);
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
      await Promise.all([closing, revoking().catch(() => {})]);
    },
  };
});
