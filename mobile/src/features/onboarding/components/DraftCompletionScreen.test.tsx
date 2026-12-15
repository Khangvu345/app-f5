import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';

import { saveOnboarding } from '../api/onboarding.api';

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
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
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
jest.mock('@/services/storage/local-db', () => ({ newOperationId: () => 'op-1' }));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { profile: unknown }) => unknown) =>
    selector({ profile: { dbName: 'giftmate-profile-1.db', serverUserId: null } }),
}));
jest.mock('../api/onboarding.api', () => ({ saveOnboarding: jest.fn() }));

const DRAFT = { name: 'Mẹ', relationship: 'FAMILY', occasion: null };

function givenDraft(draft: unknown) {
  jest
    .mocked(SecureStore.getItemAsync)
    .mockResolvedValue(draft === null ? null : JSON.stringify(draft));
}

beforeEach(() => {
  jest.resetAllMocks();
});

test('shows the draft name and asks for the full birth date', async () => {
  givenDraft(DRAFT);

  await render(<DraftCompletionScreen />);

  expect(await screen.findByText('Mẹ')).toBeTruthy();
  expect(screen.getByText('Ngày sinh *')).toBeTruthy();
  expect(screen.getByLabelText('Năm')).toBeTruthy();
});

test('does not create the recipient while the birth date is incomplete', async () => {
  givenDraft(DRAFT);
  await render(<DraftCompletionScreen />);

  await fireEvent.press(await screen.findByRole('button', { name: 'Lưu hồ sơ' }));

  expect(await screen.findByText('Hãy nhập đủ ngày, tháng và năm sinh.')).toBeTruthy();
  expect(saveOnboarding).not.toHaveBeenCalled();
});

test('saves the recipient with the full birth date and clears the draft', async () => {
  givenDraft(DRAFT);
  jest.mocked(saveOnboarding).mockResolvedValue({
    status: 'saved',
    recipientId: '7',
    eventTitle: null,
    eventId: null,
  });
  await render(<DraftCompletionScreen />);

  await fireEvent.changeText(await screen.findByLabelText('Ngày'), '5');
  await fireEvent.changeText(screen.getByLabelText('Tháng'), '3');
  await fireEvent.changeText(screen.getByLabelText('Năm'), '1960');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu hồ sơ' }));

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/(app)/(tabs)/recipients'));
  expect(saveOnboarding).toHaveBeenCalledWith(
    expect.anything(),
    { name: 'Mẹ', relationship: 'FAMILY', birthDay: '5', birthMonth: '3', birthYear: '1960' },
    null,
    { recipientOperationId: 'op-1', eventOperationId: '', savedRecipientId: null },
    expect.any(Function),
  );
  expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('onboarding_draft_v1');
});

test('keeps the recipient and drops the draft when only the occasion is blocked', async () => {
  givenDraft(DRAFT);
  jest.mocked(saveOnboarding).mockResolvedValue({ status: 'limit-reached', recipientId: '7' });
  await render(<DraftCompletionScreen />);

  await fireEvent.changeText(await screen.findByLabelText('Ngày'), '5');
  await fireEvent.changeText(screen.getByLabelText('Tháng'), '3');
  await fireEvent.changeText(screen.getByLabelText('Năm'), '1960');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu hồ sơ' }));

  expect(await screen.findByText(/Đã lưu người nhận/)).toBeTruthy();
  expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('onboarding_draft_v1');
  expect(screen.getByRole('button', { name: 'Về danh sách' })).toBeTruthy();
});

test('says there is no draft when none is stored', async () => {
  givenDraft(null);
  await render(<DraftCompletionScreen />);

  expect(await screen.findByText('Không còn hồ sơ nháp nào.')).toBeTruthy();
});
