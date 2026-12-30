import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { sendFeedback } from '../services/result-api';
import {
  rememberFeedback,
  saveIdea,
  savedDestination,
  savedGift,
} from '../services/result-storage';
import type { ProductSuggestion } from '../services/suggestions';

import { ResultViewer } from './ResultViewer';

jest.mock('@/components/ui/Icon', () => ({ Icon: jest.fn() }));
jest.mock('../services/result-api', () => ({ sendFeedback: jest.fn() }));
jest.mock('../services/result-storage', () => ({
  currentSession: () => ({
    profile: { dbName: 'local', serverUserId: '51' },
    expectedUserId: '51',
    expectedSession: 1,
  }),
  confirmedHidden: async () => [],
  contextFor: async () => null,
  recipientOccasions: async () => [],
  favourites: async () => [],
  savedGift: jest.fn(async () => null),
  savedDestination: jest.fn(async () => null),
  isGiven: () => false,
  rememberFeedback: jest.fn(),
  saveIdea: jest.fn(),
  productHistory: async () => ({ seen: new Set() }),
}));
jest.mock('@/features/recipients/api/recipients.api', () => ({
  listRecipientItems: async () => [
    {
      id: '10',
      name: 'Người thử',
      nextOccasion: { label: 'Ngày kỷ niệm', occurrenceId: '9007199254740993' },
    },
  ],
}));
jest.mock('./ViewableProducts', () => {
  const ViewableProducts = ({
    items,
    render: card,
  }: {
    items: ProductSuggestion[];
    render: (p: ProductSuggestion) => ReactElement;
  }) => card(items[0]);
  return { ViewableProducts };
});
it('mở lại hiển thị ý tưởng đã lưu về đúng đích trên máy mới', async () => {
  jest.mocked(savedDestination).mockResolvedValueOnce({
    recipientId: '10',
    occasion: 'Ngày kỷ niệm',
    occurrenceId: '9007199254740993',
  });
  jest.mocked(savedGift).mockResolvedValueOnce({ status: 'IDEA' });
  await render(<ResultViewer items={[p]} title="Lịch sử" onClose={jest.fn()} />);
  expect(await screen.findByText('Bỏ lưu ý tưởng')).toBeOnTheScreen();
});

it('hoàn tác trước khi gửi, rồi thử lại cùng mã gợi ý sau khi phản hồi mất mạng', async () => {
  const send = jest.mocked(sendFeedback);
  send.mockRejectedValueOnce(new Error('Mất mạng'));
  await render(<ResultViewer items={[p]} title="Lịch sử" onClose={jest.fn()} />);
  await fireEvent.press(await screen.findByText('Không phù hợp'));
  await fireEvent.press(screen.getByText('Hoàn tác'));
  expect(send).not.toHaveBeenCalled();
  await fireEvent.press(await screen.findByText('Không phù hợp'));
  await fireEvent.press(screen.getByText('Bỏ qua lý do'));
  expect(await screen.findByText('Mất mạng')).toBeOnTheScreen();
  expect(rememberFeedback).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Bỏ qua lý do'));
  expect(await screen.findByText('Đã ẩn các gợi ý trong danh sách này.')).toBeOnTheScreen();
  expect(send.mock.calls.map((args) => args.slice(1))).toEqual([
    [p.suggestionId, undefined],
    [p.suggestionId, undefined],
  ]);
  expect(rememberFeedback).toHaveBeenCalledTimes(1);
});
const p: ProductSuggestion = {
  productId: '2',
  requestId: '4',
  suggestionId: '9007199254740993',
  position: 1,
  productVersion: 1,
  title: 'Quà thử',
  priceVnd: 1,
  reason: 'Đúng giá',
  storeAddress: 'Cửa hàng',
};
it('máy mới cho xem chi tiết, hủy chọn giữ nguyên sổ quà và chỉ lưu sau khi chọn người lẫn dịp', async () => {
  await render(<ResultViewer items={[p]} title="Lịch sử" onClose={jest.fn()} />);
  await fireEvent.press(await screen.findByText('Xem chi tiết'));
  expect(await screen.findByText(/Mã sản phẩm 2/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Lưu ý tưởng'));
  expect(await screen.findByText('Lưu vào người và dịp đã chọn')).toBeDisabled();
  await fireEvent.press(screen.getByText('Quay lại'));
  expect(saveIdea).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Lưu ý tưởng'));
  await fireEvent.press(await screen.findByText('Người thử'));
  expect(screen.getByText('Lưu vào người và dịp đã chọn')).toBeDisabled();
  await fireEvent.press(screen.getByText('Ngày kỷ niệm'));
  await fireEvent.press(screen.getByText('Lưu vào người và dịp đã chọn'));
  expect(saveIdea).toHaveBeenCalledWith(
    expect.objectContaining({ expectedUserId: '51' }),
    { recipientId: '10', occasion: 'Ngày kỷ niệm', occurrenceId: '9007199254740993' },
    p,
  );
});
