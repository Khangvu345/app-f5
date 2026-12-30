import { act, renderHook } from '@testing-library/react-native';
import { router } from 'expo-router';

import {
  clearOnboardingDraft,
  saveOnboardingDraft,
} from '@/services/storage/onboarding-draft-storage';

import { saveOnboarding } from '../api/onboarding.api';
import { useOnboardingStore } from '../store/onboarding.store';
import type { OccasionFields } from '../types/onboarding.types';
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
jest.mock('@/services/storage/local-db', () => ({ newOperationId: (p: string) => `${p}-id` }));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { profile: unknown }) => unknown) =>
    selector({ profile: PROFILE }),
}));
jest.mock('../api/onboarding.api', () => ({
  ...jest.requireActual<object>('../api/onboarding.api'),
  saveOnboarding: jest.fn(),
}));
jest.mock('@/services/storage/onboarding-draft-storage', () => ({
  saveOnboardingDraft: jest.fn(),
  clearOnboardingDraft: jest.fn(),
}));

const PROFILE = { dbName: 'giftmate-profile-1.db', serverUserId: null };
const INITIAL = useOnboardingStore.getState();
const BIRTHDAY: OccasionFields = {
  ...EMPTY_OCCASION,
  day: '3',
  month: '11',
  year: '1980',
  isYearUnknown: false,
};

beforeEach(() => {
  jest.resetAllMocks();
  useOnboardingStore.setState(
    { ...INITIAL, isLoaded: true, name: 'Mẹ', relationship: 'FAMILY' },
    true,
  );
});

async function finishWith(occasion: OccasionFields | null) {
  const { result } = await renderHook(() => useOnboardingFlow());
  await act(async () => {
    await result.current.finish(occasion);
  });
  return result;
}

test('uses a full solar birthday as the birth date and creates the real profile', async () => {
  jest.mocked(saveOnboarding).mockResolvedValue({
    status: 'saved',
    recipientId: '1',
    eventTitle: 'Sinh nhật Mẹ',
    eventId: '5',
  });

  await finishWith(BIRTHDAY);

  expect(jest.mocked(saveOnboarding).mock.calls[0][1]).toEqual({
    name: 'Mẹ',
    relationship: 'FAMILY',
    birthDay: '3',
    birthMonth: '11',
    birthYear: '1980',
  });
  expect(saveOnboardingDraft).not.toHaveBeenCalled();
  expect(useOnboardingStore.getState().permissionPrompt).toEqual({
    eventTitle: 'Sinh nhật Mẹ',
    eventId: '5',
    dbName: PROFILE.dbName,
  });
});

test.each([
  ['the year is unknown', { ...BIRTHDAY, isYearUnknown: true, year: '' }],
  ['the calendar is lunar', { ...BIRTHDAY, calendarType: 'LUNAR' as const }],
  ['the occasion is not a birthday', { ...BIRTHDAY, occasion: 'ANNIVERSARY' as const }],
])('does not use the occasion as the birth date when %s', async (_case, occasion) => {
  jest.mocked(saveOnboarding).mockResolvedValue({ status: 'needs-birth' });

  await finishWith(occasion);

  expect(jest.mocked(saveOnboarding).mock.calls[0][1]).toMatchObject({ birthYear: '' });
});

test('keeps a draft for this profile, prefilling a known birthday, when the birth date is missing', async () => {
  jest.mocked(saveOnboarding).mockResolvedValue({ status: 'needs-birth' });
  const occasion = { ...BIRTHDAY, isYearUnknown: true, year: '' };

  await finishWith(occasion);

  expect(saveOnboardingDraft).toHaveBeenCalledWith(PROFILE, {
    name: 'Mẹ',
    relationship: 'FAMILY',
    occasion,
    knownBirthDay: '3',
    knownBirthMonth: '11',
    knownBirthYear: '',
    recipientId: null,
    recipientOperationId: 'draft-recipient-id',
    eventOperationId: 'draft-event-id',
  });
  expect(useOnboardingStore.getState().isCompleted).toBe(true);
  expect(router.replace).toHaveBeenCalledWith('/(app)/(tabs)');
});

test('keeps the whole entry as a draft when the recipient trial is used up', async () => {
  jest.mocked(saveOnboarding).mockResolvedValue({ status: 'limit-reached', recipientId: null });

  const result = await finishWith(BIRTHDAY);

  expect(result.current.limit).toBe('recipient');
  expect(saveOnboardingDraft).toHaveBeenCalledWith(PROFILE, {
    name: 'Mẹ',
    relationship: 'FAMILY',
    occasion: BIRTHDAY,
    knownBirthDay: '3',
    knownBirthMonth: '11',
    knownBirthYear: '1980',
    recipientId: null,
    recipientOperationId: 'onboarding-recipient-id',
    eventOperationId: 'onboarding-event-id',
  });
  // Chưa xong onboarding: người dùng còn ở bảng giới hạn để đăng nhập hoặc để sau.
  expect(useOnboardingStore.getState().isCompleted).toBe(false);
  expect(router.replace).not.toHaveBeenCalled();
});

test('keeps the blocked occasion with the saved recipient ID when the event limit is reached', async () => {
  jest.mocked(saveOnboarding).mockResolvedValue({ status: 'limit-reached', recipientId: '9' });

  const result = await finishWith(BIRTHDAY);

  expect(result.current.limit).toBe('event');
  expect(saveOnboardingDraft).toHaveBeenCalledWith(
    PROFILE,
    expect.objectContaining({
      recipientId: '9',
      occasion: BIRTHDAY,
      recipientOperationId: 'onboarding-recipient-id',
      eventOperationId: 'onboarding-event-id',
    }),
  );
});

test('clears the pending-occasion draft once a retry in the same session succeeds', async () => {
  jest
    .mocked(saveOnboarding)
    .mockResolvedValueOnce({ status: 'limit-reached', recipientId: '9' })
    .mockResolvedValueOnce({ status: 'saved', recipientId: '9', eventTitle: 'x', eventId: '2' });
  const { result } = await renderHook(() => useOnboardingFlow());

  await act(async () => {
    await result.current.finish(BIRTHDAY);
  });
  await act(async () => {
    await result.current.finish(BIRTHDAY);
  });

  expect(clearOnboardingDraft).toHaveBeenCalledWith(PROFILE);
});

test('opens login without marking onboarding as finished', async () => {
  const { result } = await renderHook(() => useOnboardingFlow());

  await act(async () => {
    result.current.openLogin();
  });

  expect(router.push).toHaveBeenCalledWith('/(auth)/login');
  expect(useOnboardingStore.getState().isCompleted).toBe(false);
});
