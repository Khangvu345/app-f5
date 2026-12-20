import { act, renderHook } from '@testing-library/react-native';

import { createRecipient } from '../api/recipients.api';

import { useRecipientForm } from './useRecipientForm';

jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('@/services/storage/local-db', () => ({ newOperationId: () => 'op-1' }));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign((select: (state: typeof mockState) => unknown) => select(mockState), {
    getState: () => mockState,
  }),
}));
jest.mock('../api/recipients.api', () => ({
  createRecipient: jest.fn(),
  deleteRecipient: jest.fn(),
  getDeleteImpact: jest.fn(),
  getRecipientDetail: jest.fn(),
  RecipientInUseError: class extends Error {},
  updateRecipient: jest.fn(),
}));

const mockState = { profile: { dbName: 'guest.db', serverUserId: null } };

test('đóng bảng hết lượt (chạm nền hoặc Để sau) vẫn giữ nội dung đang nhập', async () => {
  jest.mocked(createRecipient).mockResolvedValue('limit-reached');
  const { result } = await renderHook(() => useRecipientForm());

  await act(async () => {
    result.current.setValue('name', 'Mẹ');
    result.current.setValue('relationship', 'FAMILY');
    result.current.setValue('birthDay', '3');
    result.current.setValue('birthMonth', '11');
  });
  await act(async () => {
    result.current.submit();
  });
  expect(result.current.isLimitReached).toBe(true);

  await act(async () => {
    result.current.dismissLimit();
  });
  expect(result.current.isLimitReached).toBe(false);
  expect(result.current.values.name).toBe('Mẹ');
  expect(result.current.values.relationship).toBe('FAMILY');
  expect(result.current.values.birthMonth).toBe('11');

  // Thử lưu lại dùng cùng mã thao tác nên không bị tính thêm một lượt.
  await act(async () => {
    result.current.submit();
  });
  expect(createRecipient).toHaveBeenCalledTimes(2);
  expect(jest.mocked(createRecipient).mock.calls[1][2]).toBe('op-1');
});
