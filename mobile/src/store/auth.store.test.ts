import { AxiosError, type InternalAxiosRequestConfig } from 'axios';

import { useGiftsStore } from '@/features/gifts/store/gifts.store';
import type { Gift } from '@/features/gifts/types/gifts.types';
import { listRecipientItems } from '@/features/recipients/api/recipients.api';
import { useRecipientsStore } from '@/features/recipients/store/recipients.store';
import type { RecipientListItem } from '@/features/recipients/types/recipients.types';
import { authApi } from '@/services/api/auth.api';
import { apiClient } from '@/services/api/client';
import {
  linkGuestProfile,
  openAccountProfile,
  openGuestProfile,
} from '@/services/storage/local-storage';
import { sessionStorage } from '@/services/storage/session-storage';
import type { AuthResponse, StoredSession, User } from '@/types/auth';
import { ApiError } from '@/utils/api-error';

import { useAuthStore } from './auth.store';

jest.mock('@/features/recipients/api/recipients.api', () => ({ listRecipientItems: jest.fn() }));
jest.mock('@/features/gifts/api/gifts.api', () => ({}));
jest.mock('@/services/api/auth.api', () => ({
  authApi: {
    login: jest.fn(),
    register: jest.fn(),
    google: jest.fn(),
    me: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
  },
}));
jest.mock('@/services/storage/local-storage', () => ({
  openGuestProfile: jest.fn(),
  openAccountProfile: jest.fn(),
  linkGuestProfile: jest.fn(),
}));
jest.mock('@/services/storage/session-storage', () => ({
  sessionStorage: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));
const api = jest.mocked(authApi);
const storage = jest.mocked(sessionStorage);
const guest = { dbName: 'guest.db', serverUserId: null };
const account = { dbName: 'account.db', serverUserId: '9007199254740993' };
const user: User = {
  id: '9007199254740993',
  email: null,
  displayName: 'Người dùng',
  planType: 'FREE',
};
const jwt = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 60 })).toString('base64url')}.signature`;
const session: StoredSession = {
  user,
  accessToken: jwt,
  expiresAt: Date.now() + 60000,
  pendingLink: false,
  pendingSource: null,
};
const refreshable = { ...session, refreshToken: 'refresh-original' };
const rotated: AuthResponse = {
  accessToken: jwt,
  refreshToken: 'refresh-rotated',
  tokenType: 'Bearer',
  expiresIn: 60,
  user,
};
const defaultAdapter = apiClient.defaults.adapter;

function rejectUnauthorized(config: InternalAxiosRequestConfig, code = 'UNAUTHENTICATED') {
  return new AxiosError('Unauthorized', AxiosError.ERR_BAD_REQUEST, config, undefined, {
    status: 401,
    statusText: 'Unauthorized',
    headers: {},
    data: code ? { code } : undefined,
    config,
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  jest.mocked(openGuestProfile).mockResolvedValue(guest);
  jest.mocked(openAccountProfile).mockResolvedValue(account);
  jest.mocked(linkGuestProfile).mockResolvedValue(account);
  storage.get.mockResolvedValue(null);
  storage.set.mockImplementation(async (value) => {
    storage.get.mockResolvedValue(value);
  });
  storage.clear.mockImplementation(async () => {
    storage.get.mockResolvedValue(null);
  });
  useAuthStore.setState({ status: 'loading', user: null, profile: null, pendingLink: false });
});

afterEach(() => {
  apiClient.defaults.adapter = defaultAdapter;
  jest.clearAllTimers();
  jest.useRealTimers();
});

test.each(['FREE', 'PREMIUM'] as const)(
  'Quản trị viên gói %s đăng nhập, khôi phục phiên và đăng xuất độc lập với SQLite',
  async (planType) => {
    const admin = { ...user, role: 'ADMIN' as const, planType };
    useAuthStore.setState({ status: 'guest', profile: guest });
    api.login.mockResolvedValue({ ...rotated, user: admin });
    await useAuthStore.getState().login({ email: 'admin@example.invalid', password: 'test-only' });
    expect(storage.set).toHaveBeenCalledWith(
      expect.objectContaining({
        user: admin,
        pendingSource: null,
        pendingLink: false,
      }),
    );
    await useAuthStore.getState().hydrate();
    expect(useAuthStore.getState()).toMatchObject({
      status: 'authenticated',
      user: admin,
      profile: null,
    });
    expect(useAuthStore.getState().getSessionIdentity()).toBeDefined();
    await useAuthStore.getState().logout();
    expect(useAuthStore.getState()).toMatchObject({ status: 'locked', user: null, profile: null });
    expect(api.me).not.toHaveBeenCalled();
    expect(openGuestProfile).not.toHaveBeenCalled();
    expect(openAccountProfile).not.toHaveBeenCalled();
    expect(linkGuestProfile).not.toHaveBeenCalled();
  },
);

test('opens a guest profile on first launch without network', async () => {
  storage.get.mockResolvedValue(null);
  await useAuthStore.getState().hydrate();
  expect(useAuthStore.getState()).toMatchObject({ status: 'guest', profile: guest });
  expect(api.me).not.toHaveBeenCalled();
});

test('restores exact account profile offline while session remains valid', async () => {
  storage.get.mockResolvedValue(refreshable);
  api.me.mockRejectedValue(new ApiError('offline', undefined, 'NETWORK_ERROR'));
  await useAuthStore.getState().hydrate();
  expect(openAccountProfile).toHaveBeenCalledWith('9007199254740993', user.email);
  expect(api.refresh).not.toHaveBeenCalled();
  expect(useAuthStore.getState()).toMatchObject({
    status: 'authenticated',
    user,
    profile: account,
  });
});

test('expired session returns to guest without opening account data', async () => {
  storage.get.mockResolvedValue({ ...session, expiresAt: Date.now() - 1 });
  await useAuthStore.getState().hydrate();
  expect(storage.clear).toHaveBeenCalled();
  expect(openAccountProfile).not.toHaveBeenCalled();
  expect(useAuthStore.getState().status).toBe('guest');
});

test('logout clears private lists and invalidates late reads before the next tab opens', async () => {
  useAuthStore.setState({ status: 'authenticated', user, profile: account });
  const item: RecipientListItem = {
    id: '1',
    name: 'Private A',
    relationship: 'FRIEND',
    nextOccasion: null,
  };
  jest.mocked(listRecipientItems).mockResolvedValueOnce([item]);
  await useRecipientsStore.getState().load(account);
  useRecipientsStore.getState().setQuery(item.name);
  useRecipientsStore.getState().setRelationship('FRIEND');
  useGiftsStore.setState({ gifts: [{ name: 'Gift A' } as Gift] });
  let resolve!: (items: RecipientListItem[]) => void;
  jest.mocked(listRecipientItems).mockReturnValueOnce(new Promise((done) => (resolve = done)));
  const pending = useRecipientsStore.getState().load(account);

  await useAuthStore.getState().logout();
  resolve([item]);
  await pending;
  expect(useRecipientsStore.getState()).toMatchObject({
    items: [],
    query: '',
    relationship: null,
    status: 'idle',
  });
  expect(useGiftsStore.getState().gifts).toEqual([]);
});

test('registration remains a new account when a failed link is resumed after restart', async () => {
  const registered = { ...user, email: 'new@example.test' };
  useAuthStore.setState({ status: 'guest', profile: guest });
  api.register.mockResolvedValue({ ...rotated, user: registered });
  jest.mocked(linkGuestProfile).mockRejectedValueOnce(new Error('disk'));
  await expect(
    useAuthStore.getState().register({
      email: registered.email,
      displayName: registered.displayName,
      password: 'test-only',
    }),
  ).rejects.toMatchObject({ code: 'LOCAL_LINK_FAILED' });
  expect((await storage.get())?.pendingRegistration).toBe(true);
  api.me.mockResolvedValue(registered);
  await useAuthStore.getState().hydrate();
  expect(linkGuestProfile).toHaveBeenLastCalledWith(registered.id, guest, {
    email: registered.email,
    isRegistration: true,
  });
  expect((await storage.get())?.pendingRegistration).toBe(false);
  expect(useAuthStore.getState().profile).toEqual(account);
});

test('the same server ID with a different email cannot restore a cached session', async () => {
  storage.get.mockResolvedValue(refreshable);
  api.me.mockResolvedValue({ ...user, email: 'another@example.test' });
  await useAuthStore.getState().hydrate();
  expect(openAccountProfile).not.toHaveBeenCalled();
  expect(useAuthStore.getState().status).toBe('guest');
});

test('wrong login preserves guest data and session', async () => {
  useAuthStore.setState({ status: 'guest', profile: guest });
  api.login.mockRejectedValue(new ApiError('Sai mật khẩu', 401));
  await expect(
    useAuthStore.getState().login({ email: 'a@b.com', password: 'wrong' }),
  ).rejects.toThrow();
  expect(storage.clear).not.toHaveBeenCalled();
  expect(useAuthStore.getState().profile).toEqual(guest);
});

test('failed local link keeps successful login pending for the same account', async () => {
  useAuthStore.setState({ status: 'guest', profile: guest });
  api.login.mockResolvedValue(rotated);
  jest.mocked(linkGuestProfile).mockRejectedValueOnce(new Error('disk'));
  await expect(
    useAuthStore.getState().login({ email: 'a@b.com', password: 'correct' }),
  ).rejects.toMatchObject({ code: 'LOCAL_LINK_FAILED' });
  expect(useAuthStore.getState()).toMatchObject({
    status: 'guest',
    profile: guest,
    pendingLink: true,
  });
  storage.get.mockResolvedValue({ ...session, pendingLink: true, pendingSource: guest });
  await useAuthStore.getState().retryLink();
  expect(linkGuestProfile).toHaveBeenLastCalledWith(user.id, guest, {
    email: user.email,
    isRegistration: false,
  });
  expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', profile: account });
});

test('a logout during login prevents the delayed response from selecting an account', async () => {
  let resolveLogin: ((value: AuthResponse) => void) | undefined;
  api.login.mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveLogin = resolve;
      }),
  );
  useAuthStore.setState({ status: 'guest', profile: guest });
  const request = useAuthStore.getState().login({ email: 'a@b.com', password: 'correct' });
  await useAuthStore.getState().logout();
  if (!resolveLogin) throw new Error('Login did not start');
  resolveLogin(rotated);
  await request;
  expect(linkGuestProfile).not.toHaveBeenCalled();
  expect(useAuthStore.getState().status).toBe('guest');
});

test('an online rejection of a pending link requires reauthentication', async () => {
  storage.get.mockResolvedValue({ ...session, pendingLink: true, pendingSource: guest });
  api.me.mockRejectedValue(new ApiError('revoked', 401, 'UNAUTHENTICATED'));
  await useAuthStore.getState().hydrate();
  expect(storage.clear).toHaveBeenCalled();
  expect(linkGuestProfile).not.toHaveBeenCalled();
  expect(useAuthStore.getState().status).toBe('guest');
});

test('does not open account data if the session expires while checking the server', async () => {
  storage.get.mockResolvedValue({ ...session, expiresAt: Date.now() + 1000 });
  api.me.mockImplementation(async () => {
    jest.setSystemTime(Date.now() + 2000);
    return user;
  });
  await useAuthStore.getState().hydrate();
  expect(openAccountProfile).not.toHaveBeenCalled();
  expect(useAuthStore.getState().status).toBe('guest');
  expect(storage.clear).toHaveBeenCalled();
});

test('foreground check clears an expired session', async () => {
  storage.get.mockResolvedValue({ ...session, expiresAt: Date.now() - 1 });
  useAuthStore.setState({ status: 'authenticated', profile: account, user });
  await useAuthStore.getState().checkExpiry();
  expect(storage.clear).toHaveBeenCalled();
  expect(useAuthStore.getState()).toMatchObject({ status: 'guest', profile: guest });
});

test('failed secure deletion immediately closes account access and retries clearing before restore', async () => {
  useAuthStore.setState({ status: 'authenticated', profile: account, user });
  storage.clear
    .mockRejectedValueOnce(new Error('secure store unavailable'))
    .mockResolvedValue(undefined);
  await expect(useAuthStore.getState().logout()).rejects.toThrow();
  expect(useAuthStore.getState()).toMatchObject({ status: 'error', user: null, profile: null });
  storage.get.mockResolvedValue(null);
  await useAuthStore.getState().hydrate();
  expect(storage.clear).toHaveBeenCalledTimes(2);
  expect(useAuthStore.getState().status).toBe('guest');
});

test('missing secure session closes account access on foreground', async () => {
  storage.get.mockResolvedValue(null);
  useAuthStore.setState({ status: 'authenticated', profile: account, user });
  await useAuthStore.getState().checkExpiry();
  expect(useAuthStore.getState()).toMatchObject({ status: 'guest', user: null, profile: guest });
});

test('retains the issued refresh token after linking and revokes it on online logout', async () => {
  useAuthStore.setState({ status: 'guest', profile: guest });
  api.login.mockResolvedValue({ ...rotated, refreshToken: refreshable.refreshToken });
  await useAuthStore.getState().login({ email: 'a@b.com', password: 'correct' });
  expect(await storage.get()).toMatchObject({
    refreshToken: refreshable.refreshToken,
    pendingLink: false,
  });

  await useAuthStore.getState().logout();
  expect(api.logout).toHaveBeenCalledWith(jwt, refreshable.refreshToken);
  expect(await storage.get()).toBeNull();
  expect(useAuthStore.getState()).toMatchObject({ status: 'guest', profile: guest });

  await useAuthStore.getState().hydrate();
  expect(useAuthStore.getState()).toMatchObject({ status: 'guest', profile: guest });
});

test('refreshes an expired access token before opening its account on startup', async () => {
  storage.get.mockResolvedValue({ ...refreshable, expiresAt: Date.now() - 1 });
  api.refresh.mockResolvedValue(rotated);
  api.me.mockResolvedValue(user);
  await useAuthStore.getState().hydrate();
  expect(api.refresh).toHaveBeenCalledTimes(1);
  expect(api.refresh).toHaveBeenCalledWith(refreshable.refreshToken);
  expect(await storage.get()).toMatchObject({ refreshToken: rotated.refreshToken });
  expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', profile: account });
});

test('preserves an expired session for the next foreground check after a network failure', async () => {
  storage.get.mockResolvedValue({ ...refreshable, expiresAt: Date.now() - 1 });
  api.refresh
    .mockRejectedValueOnce(new ApiError('offline', undefined, 'NETWORK_ERROR'))
    .mockResolvedValueOnce(rotated);
  api.me.mockResolvedValue(user);

  await useAuthStore.getState().hydrate();
  expect(useAuthStore.getState()).toMatchObject({ status: 'guest', profile: guest });
  expect(openAccountProfile).not.toHaveBeenCalled();
  expect(storage.clear).not.toHaveBeenCalled();

  await useAuthStore.getState().checkExpiry();
  expect(api.refresh).toHaveBeenCalledTimes(2);
  expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', profile: account });
});

test('a revoked refresh credential clears the secure session', async () => {
  storage.get.mockResolvedValue({ ...refreshable, expiresAt: Date.now() - 1 });
  api.refresh.mockRejectedValue(new ApiError('revoked', 401, 'INVALID_REFRESH_TOKEN'));

  await useAuthStore.getState().hydrate();

  expect(storage.clear).toHaveBeenCalledTimes(1);
  expect(openAccountProfile).not.toHaveBeenCalled();
  expect(useAuthStore.getState()).toMatchObject({ status: 'guest', profile: guest });
});

test('a rejected logout bearer is refreshed before revoking the rotated token', async () => {
  storage.get.mockResolvedValue(refreshable);
  api.logout.mockRejectedValueOnce(new ApiError('expired', 401, 'UNAUTHENTICATED'));
  api.refresh.mockResolvedValue(rotated);

  await useAuthStore.getState().logout();

  expect(api.refresh).toHaveBeenCalledTimes(1);
  expect(api.logout.mock.calls).toEqual([
    [jwt, refreshable.refreshToken],
    [rotated.accessToken, rotated.refreshToken],
  ]);
  expect(await storage.get()).toBeNull();
});

test('offline logout closes the local profile and reports the unconfirmed server operation', async () => {
  storage.get.mockResolvedValue(refreshable);
  api.logout.mockRejectedValue(new ApiError('offline', undefined, 'NETWORK_ERROR'));

  await expect(useAuthStore.getState().logout()).rejects.toHaveProperty(
    'code',
    'SERVER_LOGOUT_UNCONFIRMED',
  );

  expect(await storage.get()).toBeNull();
  expect(useAuthStore.getState()).toMatchObject({ status: 'guest', profile: guest });
});

test('startup deletion recovery clears only the matching stored account and does not log out remotely', async () => {
  storage.get.mockResolvedValue(refreshable);
  await useAuthStore.getState().endDeletedSession('2');
  expect(storage.clear).not.toHaveBeenCalled();

  await useAuthStore.getState().endDeletedSession(user.id);
  await useAuthStore.getState().hydrate();

  expect(await storage.get()).toBeNull();
  expect(api.logout).not.toHaveBeenCalled();
  expect(openAccountProfile).not.toHaveBeenCalled();
});

function gatewayFailure(config: InternalAxiosRequestConfig, status = 502, code?: string) {
  return new AxiosError('Gateway error', AxiosError.ERR_BAD_RESPONSE, config, undefined, {
    status,
    statusText: 'Gateway error',
    headers: {},
    data: { code },
    config,
  });
}

test.each(['/auth/oauth/google/config', '/ai/quota'])(
  'retries a temporary 502 once when reading %s',
  async (path) => {
    storage.get.mockResolvedValue(refreshable);
    const adapter = jest.fn(async (config: InternalAxiosRequestConfig) => {
      if (!config.gatewayRetried) throw gatewayFailure(config);
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config };
    });
    apiClient.defaults.adapter = adapter;
    const isPublic = path.startsWith('/auth/');
    const response = await apiClient.get(path, { skipSession: isPublic });
    expect(response.status).toBe(200);
    expect(adapter).toHaveBeenCalledTimes(2);
    expect(response.config.headers.has('Authorization')).toBe(!isPublic);
  },
);

test('stops after one retry and never retries an AI submission or a configuration error', async () => {
  const adapter = jest.fn(async (config: InternalAxiosRequestConfig) => {
    if (config.url === '/ai/quota') throw gatewayFailure(config, 503, 'AI_QUOTA_NOT_CONFIGURED');
    throw gatewayFailure(config, 504);
  });
  apiClient.defaults.adapter = adapter;
  await expect(apiClient.get('/auth/oauth/google/config', { skipSession: true })).rejects.toThrow(
    /chưa sẵn sàng/,
  );
  expect(adapter).toHaveBeenCalledTimes(2);
  await expect(apiClient.post('/ai/suggestions')).rejects.toMatchObject({ status: 504 });
  await expect(apiClient.get('/ai/quota')).rejects.toMatchObject({
    code: 'AI_QUOTA_NOT_CONFIGURED',
  });
  expect(adapter).toHaveBeenCalledTimes(4);
});

test('an expired read cannot retry a 502 across logout', async () => {
  storage.get.mockResolvedValue(refreshable);
  api.me.mockResolvedValue(user);
  await useAuthStore.getState().hydrate();
  const adapter = jest.fn(async (config: InternalAxiosRequestConfig) => {
    await useAuthStore.getState().logout();
    throw gatewayFailure(config);
  });
  apiClient.defaults.adapter = adapter;
  await expect(apiClient.get('/ai/quota')).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
  expect(adapter).toHaveBeenCalledTimes(1);
});

test('a wrong deletion password keeps the account session and skips refresh', async () => {
  storage.get.mockResolvedValue(refreshable);
  api.me.mockResolvedValue(user);
  await useAuthStore.getState().hydrate();
  apiClient.defaults.adapter = async (config) => {
    throw rejectUnauthorized(config, 'WRONG_PASSWORD');
  };
  await expect(apiClient.delete('/users/me', { expectedUserId: user.id })).rejects.toMatchObject({
    status: 401,
    code: 'WRONG_PASSWORD',
  });
  expect(api.refresh).not.toHaveBeenCalled();
  expect(storage.clear).not.toHaveBeenCalled();
  expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', profile: account });
});

test('concurrent rejected bearer tokens share one rotation and each request replays once', async () => {
  storage.get.mockResolvedValue(refreshable);
  api.me.mockResolvedValue(user);
  api.refresh.mockResolvedValue(rotated);
  await useAuthStore.getState().hydrate();
  const adapter = jest.fn(async (config: InternalAxiosRequestConfig) => {
    if (!config.sessionRetried) throw rejectUnauthorized(config);
    return { data: {}, status: 200, statusText: 'OK', headers: {}, config };
  });
  apiClient.defaults.adapter = adapter;

  await Promise.all([apiClient.get('/users/me'), apiClient.get('/users/me/settings')]);
  expect(api.refresh).toHaveBeenCalledTimes(1);
  expect(api.refresh).toHaveBeenCalledWith(refreshable.refreshToken);
  expect(adapter).toHaveBeenCalledTimes(4);
  expect(await storage.get()).toMatchObject({ refreshToken: rotated.refreshToken });
  expect(storage.clear).not.toHaveBeenCalled();
});

test('a rejected retry clears the rotated session without a second refresh', async () => {
  storage.get.mockResolvedValue(refreshable);
  api.me.mockResolvedValue(user);
  api.refresh.mockResolvedValue(rotated);
  await useAuthStore.getState().hydrate();
  const adapter = jest.fn(async (config: InternalAxiosRequestConfig) => {
    throw rejectUnauthorized(config);
  });
  apiClient.defaults.adapter = adapter;

  await expect(apiClient.get('/users/me')).rejects.toMatchObject({ status: 401 });
  expect(api.refresh).toHaveBeenCalledTimes(1);
  expect(adapter).toHaveBeenCalledTimes(2);
  expect(await storage.get()).toBeNull();
  expect(useAuthStore.getState()).toMatchObject({ status: 'guest', profile: guest });
});

test('a network error during refresh keeps the locally valid profile open', async () => {
  storage.get.mockResolvedValue(refreshable);
  api.me.mockResolvedValue(user);
  api.refresh.mockRejectedValue(new ApiError('offline', undefined, 'NETWORK_ERROR'));
  await useAuthStore.getState().hydrate();
  apiClient.defaults.adapter = async (config) => {
    throw rejectUnauthorized(config);
  };

  await expect(apiClient.get('/users/me')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  expect(await storage.get()).toMatchObject({ refreshToken: refreshable.refreshToken });
  expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', profile: account });
});

test('logout during rotation revokes the rotated server token without reopening its profile', async () => {
  storage.get.mockResolvedValue(refreshable);
  api.me.mockResolvedValue(user);
  await useAuthStore.getState().hydrate();
  let resolveRotation!: (response: AuthResponse) => void;
  let started!: () => void;
  const rotationStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  api.refresh.mockImplementation(
    async () =>
      new Promise((resolve) => {
        resolveRotation = resolve;
        started();
      }),
  );
  apiClient.defaults.adapter = async (config) => {
    throw rejectUnauthorized(config);
  };

  const request = expect(apiClient.get('/users/me')).rejects.toMatchObject({ status: 401 });
  await rotationStarted;
  const logout = useAuthStore.getState().logout();
  resolveRotation(rotated);
  await Promise.all([request, logout]);

  expect(api.logout).toHaveBeenCalledTimes(1);
  expect(api.logout).toHaveBeenCalledWith(rotated.accessToken, rotated.refreshToken);
  expect(await storage.get()).toBeNull();
  expect(useAuthStore.getState()).toMatchObject({ status: 'guest', profile: guest });
});

test('an old 401 cannot rotate or clear the subsequently logged-in account', async () => {
  storage.get.mockResolvedValue(refreshable);
  api.me.mockResolvedValue(user);
  await useAuthStore.getState().hydrate();
  let deliver!: () => void;
  let started!: () => void;
  const requestStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  apiClient.defaults.adapter = async (config) =>
    new Promise((_, reject) => {
      deliver = () => reject(rejectUnauthorized(config));
      started();
    });
  const request = apiClient.get('/users/me');
  const failed = expect(request).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
  await requestStarted;
  await useAuthStore.getState().logout();
  const nextUser = { ...user, id: '2' };
  const nextProfile = { dbName: 'new.db', serverUserId: '2' };
  jest.mocked(linkGuestProfile).mockResolvedValueOnce(nextProfile);
  api.login.mockResolvedValue({ ...rotated, user: nextUser });
  await useAuthStore.getState().login({ email: 'new@example.com', password: 'correct' });
  deliver();
  await failed;
  expect(api.refresh).not.toHaveBeenCalled();
  expect(storage.clear).toHaveBeenCalledTimes(1);
  expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', profile: nextProfile });
});
