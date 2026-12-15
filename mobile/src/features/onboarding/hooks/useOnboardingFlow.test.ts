import { act, renderHook } from '@testing-library/react-native';
import { router } from 'expo-router';

import { saveOnboardingDraft } from '@/services/storage/onboarding-draft-storage';

import { saveOnboarding } from '../api/onboarding.api';
import { useOnboardingStore } from '../store/onboarding.store';
import { EMPTY_OCCASION } from '../utils/onboardingDraft';

import { useOnboardingFlow } from './useOnboardingFlow';

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    dismissAll: jest.fn(),
    canDismiss: jest.fn(() => false),
  },
}));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn() }));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { profile: unknown }) => unknown) =>
    selector({ profile: { dbName: 'giftmate-profile-1.db', serverUserId: null } }),
}));
jest.mock('../api/onboarding.api', () => ({ saveOnboarding: jest.fn() }));
jest.mock('@/services/storage/onboarding-draft-storage', () => ({
  saveOnboardingDraft: jest.fn(),
}));

const INITIAL = useOnboardingStore.getState();

beforeEach(() => {
  jest.resetAllMocks();
  useOnboardingStore.setState(
    { ...INITIAL, isLoaded: true, name: 'Mẹ', relationship: 'FAMILY' },
    true,
  );
});

test('keeps a draft and does not create a recipient when the birth date is missing', async () => {
  jest.mocked(saveOnboarding).mockResolvedValue({ status: 'needs-birth' });
  const { result } = await renderHook(() => useOnboardingFlow());

  await act(async () => {
    await result.current.finish(EMPTY_OCCASION);
  });

  expect(saveOnboardingDraft).toHaveBeenCalledWith({
    name: 'Mẹ',
    relationship: 'FAMILY',
    occasion: EMPTY_OCCASION,
  });
  expect(useOnboardingStore.getState().isCompleted).toBe(true);
  expect(router.replace).toHaveBeenCalledWith('/(app)/(tabs)');
});

test('opens the recipient limit when the first recipient cannot be saved', async () => {
  jest.mocked(saveOnboarding).mockResolvedValue({ status: 'limit-reached', recipientId: null });
  const { result } = await renderHook(() => useOnboardingFlow());

  await act(async () => {
    await result.current.finish(null);
  });

  expect(result.current.limit).toBe('recipient');
  expect(saveOnboardingDraft).not.toHaveBeenCalled();
  expect(useOnboardingStore.getState().isCompleted).toBe(false);
});

test('opens the event limit when the recipient is kept but the occasion is full', async () => {
  jest.mocked(saveOnboarding).mockResolvedValue({ status: 'limit-reached', recipientId: '9' });
  const { result } = await renderHook(() => useOnboardingFlow());

  await act(async () => {
    await result.current.finish(EMPTY_OCCASION);
  });

  expect(result.current.limit).toBe('event');
});

test('opens login without marking onboarding as finished', async () => {
  const { result } = await renderHook(() => useOnboardingFlow());

  await act(async () => {
    result.current.openLogin();
  });

  expect(router.push).toHaveBeenCalledWith('/(auth)/login');
  expect(useOnboardingStore.getState().isCompleted).toBe(false);
});
