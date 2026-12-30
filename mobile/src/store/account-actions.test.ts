import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { notificationScheduler } from '@/features/notifications/api/notification.scheduler';
import { accountApi } from '@/services/api/account.api';
import { deleteLocalAccountProfile, exportLocalProfile } from '@/services/storage/local-storage';
import {
  deleteAccountExportFiles,
  shareAccountExport,
} from '@/services/storage/share-account-export';
import type { User } from '@/types/auth';
import { ApiError } from '@/utils/api-error';

import {
  changeAccountPassword,
  exportAndShareAccount,
  hasPendingDeletion,
  recoverAccountDeletions,
  refreshAccount,
  requestAccountDeletion,
  updateDisplayName,
} from './account-actions';
import { useAuthStore } from './auth.store';

jest.mock('expo-crypto', () => ({
  getRandomBytesAsync: jest.fn(),
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('@/features/notifications/api/notification.scheduler', () => ({
  notificationScheduler: { cancelScheduled: jest.fn() },
}));
jest.mock('@/services/api/account.api', () => ({
  accountApi: {
    changePassword: jest.fn(),
    deleteMe: jest.fn(),
    deletionStatus: jest.fn(),
    exportMe: jest.fn(),
    me: jest.fn(),
    settings: jest.fn(),
    updateMe: jest.fn(),
  },
}));
jest.mock('@/services/storage/local-storage', () => ({
  deleteLocalAccountProfile: jest.fn(),
  exportLocalProfile: jest.fn(),
}));
jest.mock('@/services/storage/share-account-export', () => ({
  deleteAccountExportFiles: jest.fn(),
  shareAccountExport: jest.fn(),
}));
jest.mock('./auth.store', () => ({ useAuthStore: { getState: jest.fn() } }));

const secure = jest.mocked(SecureStore);
const api = jest.mocked(accountApi);
const profiles = {
  a: { dbName: 'a.db', serverUserId: '9007199254740993' },
  b: { dbName: 'b.db', serverUserId: '9007199254740994' },
};
const userA: User = {
  id: profiles.a.serverUserId,
  email: 'a@example.com',
  displayName: 'Tài khoản A',
  planType: 'FREE',
  canDeleteWithPassword: true,
};
const userB: User = {
  ...userA,
  id: profiles.b.serverUserId,
  email: null,
  displayName: 'Tài khoản B',
};
const endDeletedSession = jest.fn();
const updateUser = jest.fn();
const deleteProfile = jest.mocked(deleteLocalAccountProfile);
const shareExport = jest.mocked(shareAccountExport);
const secret = 'bb'.repeat(32);
const initialRequest = { expectedUserId: userA.id, expectedSession: 1 };

function activeAccount(which: 'a' | 'b', user = which === 'a' ? userA : userB) {
  jest.mocked(useAuthStore.getState).mockReturnValue({
    status: 'authenticated',
    profile: profiles[which],
    user,
    pendingLink: false,
    getSessionIdentity: () => (which === 'a' ? 1 : 2),
    endDeletedSession,
    updateUser,
    hydrate: jest.fn(),
    login: jest.fn(),
    register: jest.fn(),
    googleLogin: jest.fn(),
    retryLink: jest.fn(),
    checkExpiry: jest.fn(),
    logout: jest.fn(),
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  let stored: string | null = null;
  jest
    .mocked(getRandomBytesAsync)
    .mockImplementation(async (size) => new Uint8Array(size).fill(0xbb));
  secure.getItemAsync.mockImplementation(async () => stored);
  secure.setItemAsync.mockImplementation(async (_key, value) => {
    stored = value;
  });
  secure.deleteItemAsync.mockImplementation(async () => {
    stored = null;
  });
  activeAccount('a');
});

test('refresh and display-name updates publish the response to the scoped session', async () => {
  const refreshed = { ...userA, displayName: 'Tên trên máy chủ', planType: 'PREMIUM' } as const;
  const renamed = { ...refreshed, displayName: 'Tên mới' };
  api.me.mockResolvedValue(userA);
  api.settings.mockResolvedValue({
    displayName: refreshed.displayName,
    planType: refreshed.planType,
  });
  api.updateMe.mockResolvedValue(renamed);

  await refreshAccount(profiles.a);
  await updateDisplayName(profiles.a, renamed.displayName);

  expect(api.me).toHaveBeenCalledWith(initialRequest);
  expect(api.settings).toHaveBeenCalledWith(initialRequest);
  expect(api.updateMe).toHaveBeenCalledWith(initialRequest, renamed.displayName);
  expect(updateUser.mock.calls).toEqual([
    [refreshed, profiles.a],
    [renamed, profiles.a],
  ]);
});

test('an account switch discards a late display-name response and rejects later actions for A', async () => {
  api.updateMe.mockImplementation(async () => {
    activeAccount('b');
    return { ...userA, displayName: 'Tên cũ' };
  });

  await expect(updateDisplayName(profiles.a, 'Tên cũ')).rejects.toMatchObject({
    code: 'SESSION_CHANGED',
  });
  await expect(refreshAccount(profiles.a)).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
  expect(updateUser).not.toHaveBeenCalled();
  expect(api.me).not.toHaveBeenCalled();
});

test('a new session for the same user cannot accept a late password change', async () => {
  api.changePassword.mockImplementation(async () => {
    jest.mocked(useAuthStore.getState).mockReturnValue({
      ...useAuthStore.getState(),
      getSessionIdentity: () => 2,
    });
  });
  const payload = { currentPassword: 'currentPassword', newPassword: 'newPassword' };

  await expect(changeAccountPassword(profiles.a, payload)).rejects.toMatchObject({
    code: 'SESSION_CHANGED',
  });
  expect(api.changePassword).toHaveBeenCalledWith(initialRequest, payload);
  expect(updateUser).not.toHaveBeenCalled();
});

test('wrong password keeps the session, data, and reminders after securing the lookup receipt', async () => {
  api.deleteMe.mockImplementation(async () => {
    expect(await hasPendingDeletion(userA.id)).toBe(true);
    throw new ApiError('Mật khẩu sai', 401, 'WRONG_PASSWORD');
  });

  await expect(requestAccountDeletion(profiles.a, 'wrong')).rejects.toMatchObject({
    code: 'WRONG_PASSWORD',
  });
  expect(api.deleteMe).toHaveBeenCalledWith(initialRequest, {
    password: 'wrong',
    deletionSecret: secret,
  });
  expect(secure.setItemAsync.mock.calls[0][1]).not.toContain('wrong');
  expect(await hasPendingDeletion(userA.id)).toBe(false);
  expect(api.deletionStatus).not.toHaveBeenCalled();
  expect(endDeletedSession).not.toHaveBeenCalled();
  expect(deleteProfile).not.toHaveBeenCalled();
});

test('blocks OAuth-only deletion before requesting or saving proof', async () => {
  activeAccount('a', { ...userA, canDeleteWithPassword: false });

  await expect(requestAccountDeletion(profiles.a, 'test')).rejects.toThrow('chưa hỗ trợ');
  expect(api.deleteMe).not.toHaveBeenCalled();
  expect(secure.setItemAsync).not.toHaveBeenCalled();
  expect(deleteProfile).not.toHaveBeenCalled();
});

test('preserves A on an inconclusive request and resolves its saved receipt while B is open', async () => {
  api.deleteMe.mockRejectedValue(new ApiError('Mất kết nối', undefined, 'NETWORK_ERROR'));
  api.deletionStatus
    .mockRejectedValueOnce(new ApiError('Mất kết nối'))
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);

  await expect(requestAccountDeletion(profiles.a, 'password')).resolves.toBe('pending');
  activeAccount('b');
  await recoverAccountDeletions();

  expect(await hasPendingDeletion(userA.id)).toBe(true);
  expect(endDeletedSession).not.toHaveBeenCalled();
  expect(deleteProfile).not.toHaveBeenCalled();

  await recoverAccountDeletions();
  expect(api.deletionStatus.mock.calls).toEqual([[secret], [secret], [secret]]);
  expect(endDeletedSession.mock.calls).toEqual([[userA.id]]);
  expect(deleteAccountExportFiles).toHaveBeenCalledWith(userA.id);
  expect(deleteProfile.mock.calls).toEqual([[userA.id, notificationScheduler]]);
  expect(await hasPendingDeletion(userA.id)).toBe(false);
});

test('a pending deletion is scoped to the original profile when two emails share an ID', async () => {
  const ownerKey = `${userA.id}:${'a'.repeat(64)}`;
  const otherKey = `${userA.id}:${'b'.repeat(64)}`;
  const profile = { ...profiles.a, ownerKey };
  jest.mocked(useAuthStore.getState).mockReturnValue({ ...useAuthStore.getState(), profile });
  api.deleteMe.mockRejectedValue(new ApiError('Mất kết nối', undefined, 'NETWORK_ERROR'));
  api.deletionStatus.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  await expect(requestAccountDeletion(profile, 'password')).resolves.toBe('pending');
  expect(await hasPendingDeletion(ownerKey)).toBe(true);
  expect(await hasPendingDeletion(otherKey)).toBe(false);
  await recoverAccountDeletions(otherKey);
  expect(deleteProfile).not.toHaveBeenCalled();
  await recoverAccountDeletions();
  expect(endDeletedSession).toHaveBeenCalledWith(ownerKey);
  expect(deleteProfile).toHaveBeenCalledWith(ownerKey, notificationScheduler);
  expect(await hasPendingDeletion(ownerKey)).toBe(false);
});

test('records server confirmation before local cleanup and retries confirmed cleanup without network', async () => {
  api.deleteMe.mockResolvedValue(204);
  deleteProfile.mockRejectedValueOnce(new Error('OS error')).mockResolvedValueOnce(undefined);

  await expect(requestAccountDeletion(profiles.a, 'password')).resolves.toBe('cleanup-pending');
  expect(await hasPendingDeletion(userA.id)).toBe(true);
  expect(secure.setItemAsync.mock.calls[1][1]).toContain('"isConfirmed":true');

  await recoverAccountDeletions();
  expect(api.deletionStatus).not.toHaveBeenCalled();
  expect(deleteProfile).toHaveBeenCalledTimes(2);
  expect(await hasPendingDeletion(userA.id)).toBe(false);
});

test('a late response after a switch requires independent server confirmation for the original account', async () => {
  api.deleteMe.mockImplementation(async () => {
    activeAccount('b');
    throw new ApiError('Phiên đã thay đổi', undefined, 'SESSION_CHANGED');
  });
  api.deletionStatus.mockResolvedValue(true);

  await expect(requestAccountDeletion(profiles.a, 'password')).resolves.toBe('deleted');
  expect(api.deletionStatus).toHaveBeenCalledWith(secret);
  expect(endDeletedSession.mock.calls).toEqual([[userA.id]]);
  expect(deleteProfile.mock.calls).toEqual([[userA.id, notificationScheduler]]);
});

function prepareExport() {
  const remote = {
    user: { ...userA, accessToken: 'forbidden', password: 'forbidden' },
    settings: {
      displayName: userA.displayName,
      planType: userA.planType,
      refreshToken: 'forbidden',
    },
    exportedAt: '2026-12-03T00:00:00Z',
  };
  const local = {
    settings: {
      timezone: 'Asia/Ho_Chi_Minh',
      language: 'vi',
      currency: 'VND',
      notificationPrivacy: true,
      remindersEnabled: true,
      reminderTime: '08:00',
    },
    data: {
      recipients: [{ local_id: userA.id }],
      recipient_preferences: [],
      events: [],
      event_recipients: [],
      event_occurrences: [],
      occurrence_recipients: [],
      reminder_rules: [],
      gifts: [{ local_id: userA.id, recipient_id: userA.id }],
      budgets: [],
      expenses: [],
      occurrence_tasks: [],
      draft_preferences: [],
    },
  };
  api.exportMe.mockResolvedValue(remote);
  jest.mocked(exportLocalProfile).mockResolvedValue(local);
  return local;
}

test('shares the active profile JSON with exact keys and references and only allowed server fields', async () => {
  const local = prepareExport();

  await exportAndShareAccount(profiles.a);

  const [owner, json] = shareExport.mock.calls[0];
  expect(owner).toBe(userA.id);
  expect(api.exportMe).toHaveBeenCalledWith(initialRequest);
  expect(exportLocalProfile).toHaveBeenCalledWith(profiles.a);
  expect(JSON.parse(json)).toEqual({
    user: userA,
    settings: { displayName: userA.displayName, planType: userA.planType },
    exportedAt: '2026-12-03T00:00:00Z',
    deviceSettings: local.settings,
    data: local.data,
  });
  expect(json).not.toContain('forbidden');
});

test('aborts sharing profile A if the account changes before its file can be presented', async () => {
  prepareExport();
  shareExport.mockImplementation(async (_owner, _json, assertCurrent) => {
    activeAccount('b');
    assertCurrent();
  });

  await expect(exportAndShareAccount(profiles.a)).rejects.toMatchObject({
    code: 'SESSION_CHANGED',
  });
  expect(shareExport.mock.calls[0][0]).toBe(userA.id);
});
