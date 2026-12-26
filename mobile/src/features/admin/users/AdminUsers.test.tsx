import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { adminApi } from '@/services/api/admin.api';
import type { AdminUser } from '@/types/admin';
import { ApiError } from '@/utils/api-error';

import { AdminUsers } from './AdminUsers';

jest.mock('@expo/vector-icons', () => ({
  Feather: jest.fn(),
  Ionicons: jest.fn(),
}));
jest.mock(
  'react-native-safe-area-context',
  () =>
    jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-router', () => ({
  usePathname: () => '/admin/users',
  useFocusEffect(effect: () => void) {
    jest.requireActual('react').useEffect(effect, [effect]);
  },
}));
jest.mock('@/services/api/admin.api', () => ({
  adminApi: { users: jest.fn(), updateUserPlan: jest.fn() },
}));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (select: (state: unknown) => unknown) =>
    select({ user: { id: '1', role: 'ADMIN' }, getSessionIdentity: () => 1 }),
}));

const activeUser: AdminUser = {
  id: '2',
  email: 'demo@example.invalid',
  displayName: 'Tài khoản thử',
  role: 'USER',
  status: 'ACTIVE',
  planType: 'FREE',
};
const deletedUser: AdminUser = {
  ...activeUser,
  email: null,
  displayName: 'Tài khoản đã xóa',
  status: 'DELETED',
};
const page = { page: 0, size: 20, total: 1 };

afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

test('hàng tài khoản đã xóa chỉ hiển thị trạng thái', async () => {
  jest.mocked(adminApi.users).mockResolvedValue({
    ...page,
    items: [deletedUser],
  });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

  await render(<AdminUsers />);
  await fireEvent.press(await screen.findByText('Đã xóa · #2'));

  expect(
    screen.queryByRole('button', { name: /Tài khoản đã xóa/ }),
  ).toBeNull();
  expect(alert).not.toHaveBeenCalled();
  expect(adminApi.updateUserPlan).not.toHaveBeenCalled();
});

test('tải lại hàng khi tài khoản bị xóa sau khi mở danh sách', async () => {
  jest
    .mocked(adminApi.users)
    .mockResolvedValueOnce({ ...page, items: [activeUser] })
    .mockResolvedValue({ ...page, items: [deletedUser] });
  const message = 'Không thể đổi gói cho tài khoản đã xóa.';
  jest
    .mocked(adminApi.updateUserPlan)
    .mockRejectedValueOnce(new ApiError(message, 409, 'USER_DELETED'));
  jest
    .spyOn(Alert, 'alert')
    .mockImplementationOnce((_title, _text, buttons) => {
      buttons?.find((button) => button.text === 'Đổi gói')?.onPress?.();
    });

  await render(<AdminUsers />);
  await fireEvent.press(await screen.findByText('Tài khoản thử'));

  expect(adminApi.updateUserPlan).toHaveBeenCalledWith(
    expect.anything(),
    activeUser.id,
    'PREMIUM',
  );
  expect(await screen.findByText(message)).toBeTruthy();
  expect(await screen.findByText('Đã xóa · #2')).toBeTruthy();
  expect(screen.queryByText(/Đã đổi gói tài khoản/)).toBeNull();
});
