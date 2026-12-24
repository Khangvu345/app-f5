import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { apiClient } from '@/services/api/client';
import { ApiError } from '@/utils/api-error';

import { rememberResult, resolveProposal } from '../services/result-storage';

import { ProductSearch } from './ProductSearch';

// Lần đầu Jest tải các thành phần native của màn hình có thể lâu trên Windows.
jest.setTimeout(60000);

jest.mock('expo-router', () => ({
  useFocusEffect(effect: () => void | (() => void)) {
    jest.requireActual('react').useEffect(effect, [effect]);
  },
}));
jest.mock('../services/result-storage', () => ({
  rememberResult: jest.fn(),
  resolveProposal: jest.fn(),
  resultDestination: jest.fn(),
  currentSession: () => ({
    profile: mockState.profile,
    expectedUserId: mockState.user.id,
    expectedSession: 1,
  }),
  recipientOccasions: async () => [],
  proposals: async () => [],
}));
jest.mock('../services/result-api', () => ({
  preferNew: async (_session: unknown, _id: string, result: unknown) => result,
}));
jest.mock('./ResultViewer', () => ({ ResultViewer: jest.fn(() => null) }));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => String(++mockKey)) }));
jest.mock('@/components/ui/Icon', () => ({ Icon: jest.fn() }));
jest.mock('@/services/api/client', () => ({ apiClient: { post: jest.fn() } }));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign((select: (state: typeof mockState) => unknown) => select(mockState), {
    getState: () => mockState,
  }),
}));
jest.mock('@/features/recipients/api/recipients.api', () => ({
  listRecipientItems: async () => [
    { id: '1', name: 'An' },
    { id: '2', name: 'Bình' },
  ],
  getRecipientDetail: async (_: unknown, id: string) => ({
    id,
    name: id === '1' ? 'An' : 'Bình',
    age: null,
    notes: 'Ghi chú riêng',
    likes: ['Đọc sách'],
    avoids: [],
    occupations: [],
    nextOccasion: null,
  }),
}));
let mockKey = 0;
const mockState = {
  profile: { dbName: 'test.db' },
  user: { id: '100' },
  getSessionIdentity: () => 1,
};
const post = jest.mocked(apiClient.post);
const empty = { data: { status: 'EMPTY', suggestions: [] } };
async function open() {
  post.mockReset();
  const refresh = jest.fn(() => Promise.resolve());
  const view = await render(<ProductSearch refresh={refresh} exhausted={false} />);
  await fireEvent.press(await screen.findByText('An'));
  await fireEvent.press(await screen.findByText('Sinh nhật'));
  await fireEvent.changeText(screen.getByLabelText('Mức tối đa'), '500000');
  expect(post).not.toHaveBeenCalled();
  return { refresh, view };
}
it.each([false, true])('M05 chờ quyết định ghi đè trước khi mở kết quả: %s', async (accept) => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.mocked(resolveProposal).mockClear();
  const conflict = { field: 'name' as const, value: 'An mới' };
  jest.mocked(rememberResult).mockResolvedValueOnce([conflict]);
  try {
    await open();
    expect(screen.getByText(/Thông tin mâu thuẫn/)).toBeOnTheScreen();
    post.mockResolvedValueOnce({
      data: { requestId: '91', status: 'GENERATED', suggestions: [{}] },
    });
    await fireEvent.press(screen.getByText('Gợi ý sản phẩm'));
    expect(alert.mock.calls[0][1]).toBe('Tên mới: An mới');
    expect(resolveProposal).not.toHaveBeenCalled();
    expect(screen.queryByText('1 gợi ý cho An')).toBeNull();
    await act(async () => {
      alert.mock.calls[0][2]?.[accept ? 1 : 0].onPress?.();
    });
    expect(resolveProposal).toHaveBeenCalledWith(expect.anything(), '1', conflict, accept);
    expect(await screen.findByText('1 gợi ý cho An')).toBeOnTheScreen();
  } finally {
    alert.mockRestore();
  }
});

it('F01 chặn giá sai trước khi gọi API và cập nhật hạn mức', async () => {
  const { refresh } = await open();
  for (const [floor, ceiling] of [
    ['', ''],
    ['', '0'],
    ['', '-1'],
    ['-1', '500000'],
    ['500001', '500000'],
  ]) {
    await fireEvent.changeText(screen.getByLabelText('Mức tối thiểu'), floor);
    await fireEvent.changeText(screen.getByLabelText('Mức tối đa'), ceiling);
    await fireEvent.press(screen.getByText('Gợi ý sản phẩm'));
    expect(post).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  }
});

it('F02 và G16 gửi đúng lời nhắn, không kèm tên, tuổi chưa biết hoặc ghi chú riêng', async () => {
  await open();
  post.mockResolvedValueOnce(empty);
  await fireEvent.press(screen.getByText('✓ Đọc sách'));
  await fireEvent.changeText(screen.getByLabelText('Lời nhắn cho AI'), 'Quà dễ mang theo');
  await fireEvent.press(screen.getByText('Gợi ý sản phẩm'));
  expect(post).toHaveBeenCalledTimes(1);
  expect(post.mock.calls[0][1]).toEqual({
    occasion: 'Sinh nhật',
    budgetMin: 0,
    budgetMax: 500000,
    interests: [],
    occupations: [],
    avoid: [],
    additionalInstruction: 'Quà dễ mang theo',
  });
});

it('R02 bỏ thẻ đã chọn, gộp thẻ trùng và ưu tiên giá trị cần tránh khi gửi', async () => {
  await open();
  post.mockResolvedValueOnce(empty);
  async function add(group: string, value: string) {
    await fireEvent.changeText(screen.getByLabelText(`Thêm ${group}`), value);
    await fireEvent.press(screen.getByLabelText(`Chọn thêm ${group}`));
  }
  await add('sở thích', 'ĐỌC  SÁCH');
  await fireEvent.press(screen.getByText('✓ Đọc sách'));
  await add('sở thích', 'Vẽ');
  await add('nghề nghiệp', 'Giáo viên');
  await add('nghề nghiệp', 'Pha chế');
  await add('cần tránh', 'PHA  CHẾ');
  await fireEvent.press(screen.getByText('Gợi ý sản phẩm'));
  expect(post.mock.calls[0][1]).toMatchObject({
    interests: ['Vẽ'],
    occupations: ['Giáo viên'],
    avoid: ['PHA CHẾ'],
  });
});

it('gửi theo thao tác, retry giữ khóa, danh sách mới đổi khóa', async () => {
  await open();
  post
    .mockRejectedValueOnce(new ApiError('Mất mạng', undefined, 'NETWORK_ERROR'))
    .mockResolvedValue(empty);
  await fireEvent.press(screen.getByText('Gợi ý sản phẩm'));
  await fireEvent.press(await screen.findByText('Thử lại'));
  await fireEvent.press(await screen.findByText('Danh sách mới'));
  const keys = post.mock.calls.map((call) => call[2]?.headers?.['Idempotency-Key']);
  expect(keys[0]).toBeTruthy();
  expect(keys[0]).toBe(keys[1]);
  expect(keys[1]).not.toBe(keys[2]);
  expect(post.mock.calls[0][2]).toMatchObject({ expectedUserId: '100', expectedSession: 1 });
});
it('hủy giữ form, bỏ phản hồi đến muộn, chuyển hồ sơ xóa tiêu chí cũ', async () => {
  const { refresh } = await open();
  let finish: () => void = () => undefined;
  post.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve(empty);
      }),
  );
  await fireEvent.press(screen.getByText('Gợi ý sản phẩm'));
  await fireEvent.press(await screen.findByText('Hủy tìm kiếm'));
  expect(post.mock.calls[0][2]?.signal?.aborted).toBe(true);
  expect(refresh).toHaveBeenCalledTimes(1);
  await act(async () => {
    finish();
  });
  expect(screen.queryByText(/Không có quà phù hợp/)).toBeNull();
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(screen.getByDisplayValue('500000')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Bình'));
  expect(await screen.findByText('✓ Bình')).toBeOnTheScreen();
  expect(screen.queryByDisplayValue('500000')).toBeNull();
  expect(refresh).toHaveBeenCalledTimes(1);
});

it('rời màn hình khi đang tìm thì hủy yêu cầu mà không tải hạn mức của phiên cũ', async () => {
  const { refresh, view } = await open();
  post.mockImplementationOnce(() => new Promise(() => undefined));
  await fireEvent.press(screen.getByText('Gợi ý sản phẩm'));
  await screen.findByText('Hủy tìm kiếm');
  await view.unmount();
  expect(post.mock.calls[0][2]?.signal?.aborted).toBe(true);
  expect(refresh).not.toHaveBeenCalled();
});
