import { act, renderHook } from '@testing-library/react-native';

import { saveDefaultReminders } from '../api/onboarding.api';
import { useOnboardingStore } from '../store/onboarding.store';

import { usePermissionPrompt } from './usePermissionPrompt';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));
jest.mock('@/features/notifications/hooks/useNotificationPermission', () => ({
  useNotificationPermission: () => ({
    permission: { status: 'granted' },
    refresh: mockRefresh,
    request: jest.fn(),
    openSettings: jest.fn(),
  }),
}));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign((select: (state: typeof mockState) => unknown) => select(mockState), {
    getState: () => mockState,
  }),
}));
jest.mock('../api/onboarding.api', () => ({
  saveDefaultReminders: jest.fn(async () => undefined),
}));

const mockRefresh = jest.fn(async () => ({ status: 'granted' }));
const mockState = { profile: { dbName: 'giftmate-profile-1.db', serverUserId: null } };

beforeEach(() => {
  jest.mocked(saveDefaultReminders).mockClear();
  mockState.profile = { dbName: 'giftmate-profile-1.db', serverUserId: null };
});

test('đã có quyền thì đặt nhắc mặc định cho đúng dịp của hồ sơ hiện tại', async () => {
  useOnboardingStore.getState().setPermissionPrompt({
    eventTitle: 'Sinh nhật Mẹ',
    eventId: '5',
    dbName: 'giftmate-profile-1.db',
  });
  await renderHook(() => usePermissionPrompt());
  await act(async () => undefined);

  expect(saveDefaultReminders).toHaveBeenCalledWith(mockState.profile, '5');
  expect(useOnboardingStore.getState().permissionPrompt).toBeNull();
});

test('lời nhắc của hồ sơ khác bị bỏ, không đặt nhắc sang hồ sơ hiện tại', async () => {
  useOnboardingStore.getState().setPermissionPrompt({
    eventTitle: 'Sinh nhật Mẹ',
    eventId: '5',
    dbName: 'giftmate-profile-1.db',
  });
  mockState.profile = { dbName: 'giftmate-profile-2.db', serverUserId: null };
  const { result } = await renderHook(() => usePermissionPrompt());
  await act(async () => undefined);

  expect(saveDefaultReminders).not.toHaveBeenCalled();
  expect(result.current.isVisible).toBe(false);
  expect(useOnboardingStore.getState().permissionPrompt).toBeNull();
});
