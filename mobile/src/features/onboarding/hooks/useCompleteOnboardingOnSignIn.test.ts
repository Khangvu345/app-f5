import { renderHook } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';

import { useOnboardingStore } from '../store/onboarding.store';

import { useCompleteOnboardingOnSignIn } from './useCompleteOnboardingOnSignIn';

jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn() }));
let mockStatus = 'guest';
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { status: string }) => unknown) =>
    selector({ status: mockStatus }),
}));

const INITIAL = useOnboardingStore.getState();

beforeEach(() => {
  jest.resetAllMocks();
  useOnboardingStore.setState(INITIAL, true);
});

test.each(['guest', 'loading', 'locked'])(
  'keeps onboarding open while the status is %s',
  async (status) => {
    mockStatus = status;

    await renderHook(() => useCompleteOnboardingOnSignIn());

    expect(useOnboardingStore.getState().isCompleted).toBe(false);
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  },
);

test('marks onboarding done once any sign-in succeeds (email, registration or Google)', async () => {
  mockStatus = 'guest';
  const view = await renderHook(() => useCompleteOnboardingOnSignIn());

  mockStatus = 'authenticated';
  await view.rerender({});

  expect(useOnboardingStore.getState().isCompleted).toBe(true);
  expect(SecureStore.setItemAsync).toHaveBeenCalledWith('onboarding_completed_v1', '1');
});
