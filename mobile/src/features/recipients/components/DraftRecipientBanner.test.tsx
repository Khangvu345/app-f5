import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { readOnboardingDraft } from '@/services/storage/onboarding-draft-storage';
import type { OnboardingDraft } from '@/types/onboarding-draft';

import { DraftRecipientBanner } from './DraftRecipientBanner';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<{
    useEffect: (effect: () => void, deps: unknown[]) => void;
  }>('react');
  return {
    router: { push: jest.fn() },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('@/services/storage/onboarding-draft-storage', () => ({
  readOnboardingDraft: jest.fn(),
}));
let mockProfile = { dbName: 'giftmate-profile-1.db', serverUserId: null as string | null };
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { profile: unknown }) => unknown) =>
    selector({ profile: mockProfile }),
}));

const DRAFT: OnboardingDraft = {
  name: 'Mẹ',
  relationship: null,
  occasion: null,
  knownBirthDay: '',
  knownBirthMonth: '',
  knownBirthYear: '',
  recipientId: null,
  recipientOperationId: 'r',
  eventOperationId: 'e',
};

beforeEach(() => {
  jest.resetAllMocks();
  mockProfile = { dbName: 'giftmate-profile-1.db', serverUserId: null };
});

test('renders nothing when the open profile has no draft', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue(null);

  await render(<DraftRecipientBanner />);

  expect(screen.queryByText('Hồ sơ nháp chưa được tạo')).toBeNull();
});

test('shows the draft of the open profile and opens the completion screen', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue(DRAFT);

  await render(<DraftRecipientBanner />);

  expect(await screen.findByText(/Thêm ngày sinh của Mẹ/)).toBeTruthy();
  expect(readOnboardingDraft).toHaveBeenCalledWith(mockProfile);
  await fireEvent.press(screen.getByRole('button', { name: 'Thêm ngày sinh' }));
  expect(router.push).toHaveBeenCalledWith('/recipients/complete-draft');
});

test('shows a pending occasion once the recipient has been saved', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue({ ...DRAFT, recipientId: '3' });

  await render(<DraftRecipientBanner />);

  expect(await screen.findByText('Dịp đang chờ thêm')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Thêm dịp' })).toBeTruthy();
});

test('hides the previous profile draft after switching profile', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValueOnce(DRAFT).mockResolvedValueOnce(null);
  const view = await render(<DraftRecipientBanner />);
  expect(await screen.findByText(/Thêm ngày sinh của Mẹ/)).toBeTruthy();

  mockProfile = { dbName: 'giftmate-profile-2.db', serverUserId: '42' };
  await view.rerender(<DraftRecipientBanner />);

  expect(screen.queryByText(/Thêm ngày sinh của Mẹ/)).toBeNull();
  expect(readOnboardingDraft).toHaveBeenLastCalledWith(mockProfile);
});

test('asks a guest to sign in to save a draft kept by the recipient trial limit', async () => {
  jest.mocked(readOnboardingDraft).mockResolvedValue({
    ...DRAFT,
    knownBirthDay: '3',
    knownBirthMonth: '11',
    knownBirthYear: '1980',
  });

  await render(<DraftRecipientBanner />);

  expect(await screen.findByText('Hồ sơ nháp chưa được lưu')).toBeTruthy();
  expect(screen.getByText(/Đăng nhập rồi lưu lại/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Lưu hồ sơ' })).toBeTruthy();
});

test('lets a signed-in user save that draft directly', async () => {
  mockProfile = { dbName: 'giftmate-profile-2.db', serverUserId: '42' };
  jest.mocked(readOnboardingDraft).mockResolvedValue({
    ...DRAFT,
    knownBirthDay: '3',
    knownBirthMonth: '11',
    knownBirthYear: '1980',
  });

  await render(<DraftRecipientBanner />);

  expect(await screen.findByText(/Lưu ngay để được nhắc đúng dịp/)).toBeTruthy();
});

test('tells a signed-in user to add the pending occasion now, without asking to log in', async () => {
  mockProfile = { dbName: 'giftmate-profile-2.db', serverUserId: '42' };
  jest.mocked(readOnboardingDraft).mockResolvedValue({ ...DRAFT, recipientId: '3' });

  await render(<DraftRecipientBanner />);

  expect(await screen.findByText(/Thêm dịp ngay/)).toBeTruthy();
  expect(screen.queryByText(/Đăng nhập/)).toBeNull();
});
