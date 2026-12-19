import { act, renderHook } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';

import { useAuthStore } from '@/store/auth.store';

import { useOnboardingStore } from '../store/onboarding.store';

import { useResetOnboardingOnSignOut } from './useCompleteOnboardingOnSignIn';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('@/store/auth.store', () => {
  const { create } = jest.requireActual('zustand');
  return { useAuthStore: create(() => ({ status: 'authenticated', signOutReason: undefined })) };
});

const INITIAL = useOnboardingStore.getState();

beforeEach(() => {
  jest.resetAllMocks();
  useOnboardingStore.setState({ ...INITIAL, isCompleted: true }, true);
  useAuthStore.setState({ status: 'authenticated', signOutReason: undefined });
});

/** Mô phỏng closeSession: lý do đi cùng trạng thái cuối (guest), như trong auth.store. */
async function closeSession(reason: 'user' | 'expired') {
  await act(async () => {
    useAuthStore.setState({ status: 'guest', signOutReason: reason });
    await Promise.resolve();
  });
}

test('đăng xuất thật (lý do user) thì reset onboarding', async () => {
  await renderHook(() => useResetOnboardingOnSignOut());

  await closeSession('user');

  expect(useOnboardingStore.getState().isCompleted).toBe(false);
  expect(SecureStore.deleteItemAsync).toHaveBeenCalled();
});

test('phiên hết hạn (lý do expired) không reset onboarding', async () => {
  await renderHook(() => useResetOnboardingOnSignOut());

  await closeSession('expired');

  expect(useOnboardingStore.getState().isCompleted).toBe(true);
  expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
});

test('lý do đóng phiên được xóa sau khi hook đọc, không lan sang lần sau', async () => {
  await renderHook(() => useResetOnboardingOnSignOut());

  await closeSession('user');

  expect(useAuthStore.getState().signOutReason).toBeUndefined();
});
