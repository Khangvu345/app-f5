import { fireEvent, render, screen } from '@testing-library/react-native';

import { historyPage, historyDetail } from '../services/result-api';
import {
  cachedResults,
  currentSession,
  favourites,
  historyLabels,
  setFavourite,
} from '../services/result-storage';
import type { GiftResult } from '../services/suggestions';
import { historyTitle } from '../utils/history';

import { ResultHistory } from './ResultHistory';
import { ResultViewer } from './ResultViewer';

jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'View' }));
jest.mock('../services/result-api', () => ({ historyPage: jest.fn(), historyDetail: jest.fn() }));
jest.mock('../services/result-storage', () => ({
  currentSession: jest.fn(),
  historyLabels: jest.fn(),
  cachedResults: jest.fn(),
  favourites: jest.fn(),
  setFavourite: jest.fn(),
}));
jest.mock('./ResultViewer', () => ({ ResultViewer: jest.fn(() => null) }));

const session = {
  profile: { dbName: 'a.db', serverUserId: '1' },
  expectedSession: 1,
  expectedUserId: '1',
};
const product = {
  productId: '2',
  requestId: '98881',
  suggestionId: '3',
  title: 'Sách',
  priceVnd: 50000,
  position: 1,
  productVersion: 1,
  reason: 'Đọc sách',
};
const first = {
  requestId: '98881',
  createdAt: '2026-12-20T05:00:00Z',
  suggestions: [product],
} as GiftResult;
const second = { ...first, requestId: '98882', createdAt: '2026-12-20T05:00:01Z' };
const labels = new Map([[first.requestId, 'An · Sinh nhật']]);
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(currentSession).mockReturnValue(session);
  jest.mocked(historyLabels).mockResolvedValue(labels);
  jest.mocked(cachedResults).mockResolvedValue([]);
  jest.mocked(favourites).mockResolvedValue([]);
  jest.mocked(historyPage).mockResolvedValue({ total: 2, items: [first, second] });
});
test('gộp trang trùng, mở đúng lần cùng ngày kể cả khi thiếu hồ sơ', async () => {
  jest.mocked(historyPage).mockResolvedValueOnce({ items: [first], total: 21 });
  jest.mocked(historyDetail).mockResolvedValue(second);
  await render(<ResultHistory onClose={jest.fn()} />);
  await fireEvent.press(await screen.findByText('Tải thêm'));
  const title = historyTitle(second, labels);
  const row = await screen.findByText(title);
  expect(screen.getAllByText(/An · Sinh nhật/)).toHaveLength(1);
  expect(screen.queryByText(/9888/)).toBeNull();
  await fireEvent.press(row);
  expect(historyDetail).toHaveBeenCalledWith(session, second.requestId);
  expect(jest.mocked(ResultViewer).mock.calls[0][0].title).toBe(title);
});
test('mất mạng vẫn mở được bản trên máy và không nhân đôi', async () => {
  jest.mocked(historyPage).mockRejectedValueOnce(new Error('offline'));
  jest.mocked(cachedResults).mockResolvedValue([first, first]);
  await render(<ResultHistory onClose={jest.fn()} />);
  await screen.findByText('Thử tải lại');
  await fireEvent.press(screen.getByText('Đã xem trên máy'));
  await fireEvent.press(await screen.findByText(/An · Sinh nhật/));
  expect(historyDetail).not.toHaveBeenCalled();
  expect(jest.mocked(ResultViewer).mock.calls[0][0].items).toEqual([product]);
});
test('mở thẻ yêu thích, bỏ món cuối và kiểm tra lại sau khi đóng', async () => {
  jest.mocked(favourites).mockResolvedValueOnce([product]).mockResolvedValueOnce([product]);
  const view = await render(<ResultHistory onClose={jest.fn()} />);
  await fireEvent.press(screen.getByText('Sản phẩm yêu thích'));
  await fireEvent.press(await screen.findByLabelText('Mở Sách'));
  expect(jest.mocked(ResultViewer).mock.calls[0][0]).toMatchObject({
    items: [product],
    openDetail: true,
  });
  await view.rerender(<ResultHistory key="reopen" onClose={jest.fn()} />);
  await fireEvent.press(screen.getByText('Sản phẩm yêu thích'));
  await fireEvent.press(await screen.findByLabelText('Bỏ yêu thích Sách'));
  expect(setFavourite).toHaveBeenCalledWith(session, product, false);
  await screen.findByText('Chưa có sản phẩm yêu thích.');
  await view.rerender(<ResultHistory key="again" onClose={jest.fn()} />);
  await fireEvent.press(screen.getByText('Sản phẩm yêu thích'));
  await screen.findByText('Chưa có sản phẩm yêu thích.');
});

test('hai lần trùng thời gian vẫn có tên phân biệt và không lộ mã', async () => {
  jest.mocked(historyLabels).mockResolvedValue(new Map());
  jest
    .mocked(historyPage)
    .mockResolvedValue({ items: [first, { ...second, createdAt: first.createdAt }], total: 2 });
  jest.mocked(historyDetail).mockResolvedValue(second);
  await render(<ResultHistory onClose={jest.fn()} />);
  await fireEvent.press(await screen.findByText(/Mục 2$/));
  expect(historyDetail).toHaveBeenCalledWith(session, second.requestId);
});
