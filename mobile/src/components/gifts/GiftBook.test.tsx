import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import GiftsScreen from '@/app/(app)/gifts';
import {
  loadExpenses,
  loadGiftBook,
  editIdea,
  archiveGift,
  updateGiftStatus,
  type Expense,
  type Gift,
} from '@/services/storage/gifts';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'View',
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
jest.mock('@/components/ui/Icon', () => ({ Icon: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'test' }));
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: jest.fn().mockReturnValue({ serverUserId: '1', dbName: 'test.db' }),
}));
jest.mock('@/services/storage/gifts', () => ({
  loadGiftBook: jest.fn(),
  loadExpenses: jest.fn().mockResolvedValue({ expenses: [], totals: [] }),
  archiveGift: jest.fn(),
  editIdea: jest.fn(),
  updateGiftStatus: jest.fn(),
  findDuplicateGifts: async () => [],
  displayAmount: (minor: string) => {
    const fraction = minor.slice(-2);
    return minor.slice(0, -2) + (fraction === '00' ? '' : ',' + fraction);
  },
  EXPENSE_NAMES: { GIFT: 'Tiền quà', SHIPPING: 'Vận chuyển' },
  STATUS_NAMES: { IDEA: 'Ý tưởng', SELECTED: 'Đã chọn', PURCHASED: 'Đã mua', GIVEN: 'Đã tặng' },
  NEXT_STATUS: { IDEA: ['SELECTED'], SELECTED: ['PURCHASED'], PURCHASED: ['GIVEN'], GIVEN: [] },
}));
afterEach(() => jest.restoreAllMocks());
test('tìm không dấu, xem, chỉnh sửa, chuyển trạng thái và xác nhận xóa', async () => {
  const item: Gift = {
    id: '7',
    name: 'Đồng hồ',
    status: 'IDEA',
    recipientId: '3',
    recipient: 'An',
    occasion: null,
    occurrenceId: null,
    estimatedX100: null,
    category: '',
    note: '',
    url: '',
    purchasedOn: null,
    givenOn: null,
  };
  const book = { gifts: [item], recipients: [{ id: '3', name: 'An' }], occasions: [] };
  jest.mocked(loadGiftBook).mockResolvedValue(book);
  await render(<GiftsScreen />);
  const search = await screen.findByLabelText('Tìm trong sổ quà');
  await fireEvent.changeText(search, 'sách');
  expect(screen.queryByText(item.name)).toBeNull();
  await fireEvent.changeText(search, 'dong ho');
  await fireEvent.press(screen.getByText(item.name));
  await fireEvent.press(await screen.findByText('Sửa ý tưởng'));
  await fireEvent.changeText(screen.getByLabelText('Ghi chú'), 'QA');
  await fireEvent.press(screen.getByText('Lưu'));
  expect(editIdea).toHaveBeenCalledWith(
    expect.anything(),
    '7',
    expect.objectContaining({ note: 'QA' }),
  );
  jest
    .mocked(loadGiftBook)
    .mockResolvedValue({ ...book, gifts: [{ ...item, status: 'SELECTED' }] });
  await fireEvent.press(await screen.findByText('Chuyển sang đã chọn'));
  expect(updateGiftStatus).toHaveBeenCalledWith(
    expect.anything(),
    '7',
    'SELECTED',
    expect.any(String),
  );
  await screen.findByText(/An · Đã chọn/);
  jest.mocked(loadGiftBook).mockResolvedValue({ ...book, gifts: [] });
  jest
    .spyOn(Alert, 'alert')
    .mockImplementationOnce((_t, _m, buttons) =>
      buttons?.find((b) => b.text === 'Xóa quà')?.onPress?.(),
    );
  await fireEvent.press(screen.getByText('Xóa quà'));
  await screen.findByText('Bạn chưa lưu ý tưởng quà nào.');
  expect(archiveGift).toHaveBeenCalledWith(expect.anything(), '7');
});

describe('M05: Sổ quà → Đã chọn → Chuyển sang đã mua', () => {
  const chosen: Gift = {
    id: '8',
    name: 'Khăn len',
    status: 'SELECTED',
    recipientId: '3',
    recipient: 'An',
    occasion: null,
    occurrenceId: null,
    estimatedX100: '50000000',
    category: '',
    note: '',
    url: '',
    purchasedOn: null,
    givenOn: null,
  };
  const paid = (id: string, amountX100: string, overrides: Partial<Expense> = {}): Expense => ({
    id,
    amountX100,
    occurrenceId: null,
    currency: 'VND',
    date: '2026-12-20',
    type: 'GIFT',
    description: '',
    counted: 1,
    ...overrides,
  });
  const NEW_PRICE = 'Thực chi (có thể bỏ trống)';

  function mockBook(gift: Gift) {
    jest
      .mocked(loadGiftBook)
      .mockResolvedValue({ gifts: [gift], recipients: [{ id: '3', name: 'An' }], occasions: [] });
  }

  async function openPurchase(gift: Gift, expenses: Expense[]) {
    jest.mocked(updateGiftStatus).mockClear();
    jest.mocked(loadExpenses).mockResolvedValue({ expenses, totals: [] });
    mockBook(gift);
    await render(<GiftsScreen />);
    await fireEvent.press(await screen.findByText(gift.name));
    await fireEvent.press(await screen.findByText('Chuyển sang đã mua'));
    await screen.findByText('Ghi nhận mua quà');
  }

  test('điền giá dự kiến, sửa thành 450.000 rồi tặng mà không ghi chi lần hai', async () => {
    await openPurchase(chosen, []);
    const price = screen.getByLabelText(NEW_PRICE);
    expect(price).toHaveProp('value', '500.000');
    await fireEvent.changeText(price, '450.000');
    mockBook({ ...chosen, status: 'PURCHASED' });
    await fireEvent.press(screen.getByText('Xác nhận đã mua'));
    expect(updateGiftStatus).toHaveBeenLastCalledWith(
      expect.anything(),
      '8',
      'PURCHASED',
      expect.any(String),
      { key: 'test', expense: expect.objectContaining({ amount: '450000', currency: 'VND' }) },
    );
    await fireEvent.press(await screen.findByText('Chuyển sang đã tặng'));
    expect(jest.mocked(updateGiftStatus).mock.lastCall).toEqual([
      expect.anything(),
      '8',
      'GIVEN',
      expect.any(String),
    ]);
  }, 30000);

  test('quay lại không lưu; quà chưa có giá thì để trống', async () => {
    await openPurchase({ ...chosen, estimatedX100: null }, []);
    expect(screen.getByLabelText(NEW_PRICE)).toHaveProp('value', '');
    await fireEvent.press(screen.getByText('Quay lại'));
    expect(await screen.findByText('Chuyển sang đã mua')).toBeOnTheScreen();
    expect(updateGiftStatus).not.toHaveBeenCalled();
  }, 30000);

  test('ưu tiên tổng tiền quà đã lưu, không tính phí vận chuyển', async () => {
    await openPurchase(chosen, [
      paid('2', '15000000'),
      paid('1', '30000000'),
      paid('3', '3000000', { type: 'SHIPPING' }),
    ]);
    expect(screen.getByLabelText('Tổng tiền quà (VND)')).toHaveProp('value', '450.000');
    expect(screen.queryByLabelText('Mã tiền tệ')).toBeNull();
  }, 30000);

  test('quà đã trả bằng ngoại tệ giữ đúng tiền tệ, không điền giá dự kiến VND', async () => {
    await openPurchase(chosen, [paid('1', '1250', { currency: 'USD' })]);
    expect(screen.getByLabelText('Tổng tiền quà (USD)')).toHaveProp('value', '12,50');
    await fireEvent.press(screen.getByText('Xác nhận đã mua'));
    expect(jest.mocked(updateGiftStatus).mock.lastCall?.[4]?.expense).toMatchObject({
      amount: '12,50',
      currency: 'USD',
    });
  }, 30000);
});
