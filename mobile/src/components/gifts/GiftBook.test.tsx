import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import GiftsScreen from '@/app/(app)/gifts';
import {
  loadGiftBook,
  editIdea,
  archiveGift,
  updateGiftStatus,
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
  loadExpenses: async () => ({ expenses: [], totals: [] }),
  archiveGift: jest.fn(),
  editIdea: jest.fn(),
  updateGiftStatus: jest.fn(),
  findDuplicateGifts: async () => [],
  STATUS_NAMES: { IDEA: 'Ý tưởng', SELECTED: 'Đã chọn' },
  NEXT_STATUS: { IDEA: ['SELECTED'], SELECTED: [] },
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
