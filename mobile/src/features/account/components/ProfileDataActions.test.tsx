import { fireEvent, render, screen } from '@testing-library/react-native';

import {
  exportAndShareAccount,
  hasPendingDeletion,
  recoverAccountDeletions,
  requestAccountDeletion,
} from '@/store/account-actions';
import type { User } from '@/types/auth';
import { ApiError } from '@/utils/api-error';

import { ProfileDataActions } from './ProfileDataActions';

jest.mock('expo-router', () => ({
  useFocusEffect(effect: () => void | (() => void)) {
    jest.requireActual('react').useEffect(effect, [effect]);
  },
}));

jest.mock('@/store/account-actions', () => ({
  exportAndShareAccount: jest.fn(),
  hasPendingDeletion: jest.fn(),
  recoverAccountDeletions: jest.fn(),
  requestAccountDeletion: jest.fn(),
}));

const user: User = {
  id: '9007199254740993',
  email: 'test@example.com',
  displayName: 'Lan Anh',
  planType: 'FREE',
  canDeleteWithPassword: true,
};

const profile = { dbName: 'account.db', serverUserId: user.id };
const logout = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(hasPendingDeletion).mockResolvedValue(false);
});

test('xuất dữ liệu của hồ sơ được hiển thị', async () => {
  await render(<ProfileDataActions profile={profile} user={user} logout={logout} />);

  await fireEvent.press(screen.getByRole('button', { name: 'Xuất dữ liệu JSON' }));

  expect(exportAndShareAccount).toHaveBeenCalledWith(profile);
});

test('xóa tài khoản xác nhận mật khẩu và cho kiểm tra yêu cầu đang chờ', async () => {
  jest
    .mocked(requestAccountDeletion)
    .mockRejectedValueOnce(new ApiError('Mật khẩu không đúng.', 401))
    .mockResolvedValueOnce('pending');

  await render(<ProfileDataActions profile={profile} user={user} logout={logout} />);

  await fireEvent.press(screen.getByRole('button', { name: 'Xóa tài khoản' }));
  await fireEvent.changeText(screen.getByLabelText('Mật khẩu hiện tại'), 'nhap-roi-huy');
  await fireEvent.press(screen.getByRole('button', { name: 'Hủy' }));

  expect(screen.queryByLabelText('Mật khẩu hiện tại')).toBeNull();
  expect(requestAccountDeletion).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole('button', { name: 'Xóa tài khoản' }));

  expect(screen.getByLabelText('Mật khẩu hiện tại')).toHaveDisplayValue('');

  await fireEvent.changeText(screen.getByLabelText('Mật khẩu hiện tại'), 'sai');
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận xóa' }));

  expect(await screen.findByText('Mật khẩu không đúng.')).toBeOnTheScreen();
  expect(screen.getByLabelText('Mật khẩu hiện tại')).toHaveDisplayValue('');

  await fireEvent.changeText(screen.getByLabelText('Mật khẩu hiện tại'), 'MatKhau-123');
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận xóa' }));

  expect(requestAccountDeletion).toHaveBeenLastCalledWith(profile, 'MatKhau-123');

  const check = await screen.findByRole('button', { name: 'Kiểm tra trạng thái yêu cầu' });

  await fireEvent.press(check);

  expect(recoverAccountDeletions).toHaveBeenCalledWith(user.id);
});

test('tài khoản nhà cung cấp hiển thị tình trạng hỗ trợ xóa', async () => {
  await render(
    <ProfileDataActions
      profile={profile}
      user={{ ...user, canDeleteWithPassword: false }}
      logout={logout}
    />,
  );

  expect(screen.queryByRole('button', { name: 'Xóa tài khoản' })).toBeNull();
  expect(screen.getByText('Chưa hỗ trợ xóa tài khoản đăng nhập bằng Google.')).toBeOnTheScreen();
});
