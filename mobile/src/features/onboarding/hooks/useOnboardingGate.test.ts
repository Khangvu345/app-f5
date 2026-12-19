import { renderHook, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';

import { hasExistingData } from '../api/onboarding.api';
import { useOnboardingStore } from '../store/onboarding.store';

import { useOnboardingGate } from './useOnboardingGate';

const PROFILE = { dbName: 'giftmate-profile-1.db' };

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
}));
let mockStatus = 'guest';
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { profile: unknown; status: string }) => unknown) =>
    selector({ profile: PROFILE, status: mockStatus }),
}));
jest.mock('../api/onboarding.api', () => ({ hasExistingData: jest.fn() }));

const INITIAL = useOnboardingStore.getState();

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(SecureStore.getItemAsync).mockResolvedValue(null);
  useOnboardingStore.setState(INITIAL, true);
  mockStatus = 'guest';
});

test('shows onboarding on a fresh device with no recipient or event', async () => {
  jest.mocked(hasExistingData).mockResolvedValue(false);

  const { result } = await renderHook(() => useOnboardingGate());

  await waitFor(() => expect(result.current).toBe('show'));
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
});

test('skips onboarding and remembers it for an existing profile with data', async () => {
  jest.mocked(hasExistingData).mockResolvedValue(true);

  const { result } = await renderHook(() => useOnboardingGate());

  await waitFor(() => expect(result.current).toBe('skip'));
  await waitFor(() =>
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('onboarding_completed_v1', '1'),
  );
});

test('skips onboarding when the data cannot be read, without remembering it as completed', async () => {
  jest.mocked(hasExistingData).mockRejectedValue(new Error('database locked'));

  const { result } = await renderHook(() => useOnboardingGate());

  await waitFor(() => expect(result.current).toBe('skip'));
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
});

test('never shows onboarding to a signed-in user, even with an empty profile', async () => {
  mockStatus = 'authenticated';
  jest.mocked(hasExistingData).mockResolvedValue(false);

  const { result } = await renderHook(() => useOnboardingGate());

  expect(result.current).toBe('skip');
  expect(hasExistingData).not.toHaveBeenCalled();
});
