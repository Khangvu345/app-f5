import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import type { Gift } from '../types/gifts.types';

import { GiftStatusSheet } from './GiftStatusSheet';
import { GivenGiftScreen } from './GivenGiftScreen';

const mockTransition = jest.fn();
const mockState = { profile: { dbName: 'account.db', serverUserId: '1' } };
let mockGift: Gift;

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => ({ giftId: '7' }),
}));
jest.mock('@/components/ui/Icon', () => ({ Icon: jest.fn() }));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (select: (state: typeof mockState) => unknown) => select(mockState),
}));
jest.mock('@/services/storage/local-db', () => ({ newOperationId: () => 'operation' }));
jest.mock('../api/gifts.api', () => ({
  createGivenGift: jest.fn(),
  DuplicateGiftError: class extends Error {},
  SplitExpenseError: class extends Error {},
}));
jest.mock('../hooks/useGift', () => ({
  useGift: () => ({ gift: mockGift, isLoading: false, errorMessage: null, reload: jest.fn() }),
}));
jest.mock('../hooks/useGiftFormOptions', () => ({
  useGiftFormOptions: () => ({ recipients: [], occurrences: [] }),
}));
jest.mock('../store/gifts.store', () => ({
  useGiftsStore: (select: (state: unknown) => unknown) => select({ transition: mockTransition }),
}));

const insets = { top: 0, right: 0, bottom: 0, left: 0 };
const base: Gift = {
  id: '7',
  recipientId: '1',
  recipientName: 'Linh',
  occurrenceId: null,
  occasionTitle: null,
  occasionDate: null,
  name: 'Sách',
  category: null,
  source: 'MANUAL',
  status: 'SELECTED',
  productUrl: null,
  estimatedAmountX100: 50000000,
  actualAmountX100: null,
  hasForeignPrice: 0,
  purchasedOn: null,
  givenOn: null,
  reaction: null,
  note: null,
  followUpPromptedAt: null,
  followUpDismissedAt: null,
};

beforeEach(() => jest.clearAllMocks());

test('Đã mua: điền sẵn 500.000, sửa thành 450.000 thì lưu 450.000', async () => {
  const onSubmit = jest.fn().mockResolvedValue(undefined);
  await render(
    <SafeAreaInsetsContext.Provider value={insets}>
      <GiftStatusSheet
        gift={base}
        onClose={jest.fn()}
        onSubmit={onSubmit}
        onRecordGiven={jest.fn()}
      />
    </SafeAreaInsetsContext.Provider>,
  );
  await fireEvent.press(screen.getByText('Đã mua'));
  await fireEvent.changeText(screen.getByDisplayValue('500.000'), '450000');
  expect(onSubmit).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Cập nhật trạng thái'));
  await waitFor(() =>
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'PURCHASED', amountVnd: 450000 }),
    ),
  );
}, 30000);

test('Đã tặng: điền giá thực tế đã lưu và không ghi lại khoản chi khi giữ nguyên', async () => {
  mockGift = { ...base, status: 'PURCHASED', actualAmountX100: 45000000 };
  await render(
    <SafeAreaInsetsContext.Provider value={insets}>
      <GivenGiftScreen />
    </SafeAreaInsetsContext.Provider>,
  );
  expect(screen.getByDisplayValue('450.000')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Lưu – đánh dấu đã tặng'));
  await waitFor(() =>
    expect(mockTransition).toHaveBeenCalledWith(
      mockState.profile,
      '7',
      expect.objectContaining({ to: 'GIVEN', amountVnd: null }),
    ),
  );
}, 30000);
