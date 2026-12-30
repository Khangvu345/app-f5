import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import {
  clearOnboardingDraft,
  readOnboardingDraft,
} from '@/services/storage/onboarding-draft-storage';
import type { OnboardingDraft } from '@/types/onboarding-draft';

import { completeDraft } from '../api/onboarding.api';
import { useOnboardingStore } from '../store/onboarding.store';

import { DraftCompletionScreen } from './DraftCompletionScreen';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<{
    useEffect: (effect: () => void, deps: unknown[]) => void;
  }>('react');
  return {
    router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn() }));
jest.mock('@/components/ui/Icon', () => {
  const icon = (): null => null;
  return { Icon: icon };
});
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual<{ View: unknown }>('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { profile: unknown }) => unknown) =>
    selector({ profile: PROFILE }),
}));
jest.mock('@/services/storage/onboarding-draft-storage', () => ({
  readOnboardingDraft: jest.fn(),
  clearOnboardingDraft: jest.fn(),
}));
jest.mock('../api/onboarding.api', () => ({ completeDraft: jest.fn() }));

const PROFILE = { dbName: 'giftmate-profile-1.db', serverUserId: null };
const DRAFT: OnboardingDraft = {
  name: 'Mẹ',
  relationship: 'FAMILY',
  occasion: null,
  knownBirthDay: '',
  knownBirthMonth: '',
  knownBirthYear: '',
  recipientId: null,
  recipientOperationId: 'op-r',
  eventOperationId: 'op-e',
};
const INITIAL = useOnboardingStore.getState();

beforeEach(() => {
  jest.resetAllMocks();
  useOnboardingStore.setState(INITIAL, true);
});

async function fillBirth() {
  await fireEvent.changeText(await screen.findByLabelText('Ngày'), '5');
  await fireEvent.changeText(screen.getByLabelText('Tháng'), '3');
  await fireEvent.changeText(screen.getByLabelText('Năm'), '1960');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu hồ sơ' }));
}

test('reads the draft of the open profile and asks for the full birth date', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue(DRAFT);

  await render(<DraftCompletionScreen />);

  expect(await screen.findByText('Mẹ')).toBeTruthy();
  expect(readOnboardingDraft).toHaveBeenCalledWith(PROFILE);
  expect(screen.getByText('Ngày sinh *')).toBeTruthy();
});

test('prefills the day and month known from a birthday without a year', async () => {
  jest
    .mocked(readOnboardingDraft)
    .mockResolvedValue({ ...DRAFT, knownBirthDay: '3', knownBirthMonth: '11' });

  await render(<DraftCompletionScreen />);

  expect((await screen.findByLabelText('Ngày')).props.value).toBe('3');
  expect(screen.getByLabelText('Tháng').props.value).toBe('11');
  expect(screen.getByLabelText('Năm').props.value).toBe('');
});

test('does not save while the birth date is incomplete', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue(DRAFT);
  await render(<DraftCompletionScreen />);

  await fireEvent.press(await screen.findByRole('button', { name: 'Lưu hồ sơ' }));

  expect(await screen.findByText('Hãy nhập ngày và tháng sinh.')).toBeTruthy();
  expect(completeDraft).not.toHaveBeenCalled();
});

test('saves without an occasion and returns to the recipient list', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue(DRAFT);
  jest
    .mocked(completeDraft)
    .mockResolvedValue({ status: 'saved', recipientId: '7', eventId: null, eventTitle: null });
  await render(<DraftCompletionScreen />);

  await fillBirth();

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/(app)/(tabs)/recipients'));
  expect(completeDraft).toHaveBeenCalledWith(PROFILE, DRAFT, {
    birthDay: '5',
    birthMonth: '3',
    birthYear: '1960',
  });
  expect(useOnboardingStore.getState().permissionPrompt).toBeNull();
});

test('hands a newly created occasion to the reminder permission step on Home', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue(DRAFT);
  jest.mocked(completeDraft).mockResolvedValue({
    status: 'saved',
    recipientId: '7',
    eventId: '4',
    eventTitle: 'Sinh nhật',
  });
  await render(<DraftCompletionScreen />);

  await fillBirth();

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/(app)/(tabs)'));
  expect(useOnboardingStore.getState().permissionPrompt).toEqual({
    eventId: '4',
    eventTitle: 'Sinh nhật',
    dbName: PROFILE.dbName,
  });
});

test('says the occasion is kept when only the occasion is blocked', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue(DRAFT);
  jest.mocked(completeDraft).mockResolvedValue({ status: 'event-limit', recipientId: '7' });
  await render(<DraftCompletionScreen />);

  await fillBirth();

  expect(await screen.findByText(/dịp vẫn được giữ/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Về danh sách' })).toBeTruthy();
});

test('offers to add only the pending occasion once the recipient exists', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue({ ...DRAFT, recipientId: '7' });
  jest
    .mocked(completeDraft)
    .mockResolvedValue({ status: 'saved', recipientId: '7', eventId: '4', eventTitle: 'x' });
  await render(<DraftCompletionScreen />);

  expect(screen.queryByText('Ngày sinh *')).toBeNull();
  await fireEvent.press(await screen.findByRole('button', { name: 'Thêm dịp' }));

  await waitFor(() => expect(completeDraft).toHaveBeenCalled());
});

test('says there is no draft when none is stored', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue(null);
  await render(<DraftCompletionScreen />);

  expect(await screen.findByText('Không còn hồ sơ nháp nào.')).toBeTruthy();
});

test('explains and closes when the pending occasion recipient was deleted', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue({ ...DRAFT, recipientId: '7' });
  jest.mocked(completeDraft).mockResolvedValue({ status: 'recipient-gone' });
  await render(<DraftCompletionScreen />);

  await fireEvent.press(await screen.findByRole('button', { name: 'Thêm dịp' }));

  expect(await screen.findByText(/đã bị xóa/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Về danh sách' })).toBeTruthy();
});

test('discards the draft only after the user confirms', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue(DRAFT);
  jest.mocked(clearOnboardingDraft).mockResolvedValue();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<DraftCompletionScreen />);

  await fireEvent.press(await screen.findByRole('button', { name: 'Bỏ nháp' }));
  expect(clearOnboardingDraft).not.toHaveBeenCalled();

  const buttons = alert.mock.calls[0][2] ?? [];
  buttons.find((button) => button.text === 'Bỏ nháp')?.onPress?.();

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/(app)/(tabs)/recipients'));
  expect(clearOnboardingDraft).toHaveBeenCalledWith(PROFILE);
});

test('prefills the full birth date kept when the recipient trial was used up', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue({
    ...DRAFT,
    knownBirthDay: '3',
    knownBirthMonth: '11',
    knownBirthYear: '1980',
  });

  await render(<DraftCompletionScreen />);

  expect((await screen.findByLabelText('Năm')).props.value).toBe('1980');
});

test('opens the trial limit sheet with a login option when the recipient trial is used up', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue(DRAFT);
  jest.mocked(completeDraft).mockResolvedValue({ status: 'recipient-limit' });
  await render(<DraftCompletionScreen />);

  await fillBirth();

  expect(await screen.findByText('Bạn đã hết lượt dùng thử')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeTruthy();
  expect(clearOnboardingDraft).not.toHaveBeenCalled();
});
