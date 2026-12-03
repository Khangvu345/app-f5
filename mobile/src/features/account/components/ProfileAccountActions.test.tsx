import { fireEvent, render, screen } from '@testing-library/react-native';

import { requestAccountDeletion } from '@/store/account-actions';
import type { User } from '@/types/auth';

import { ProfileAccountActions } from './ProfileAccountActions';

jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));
jest.mock('@/services/storage/local-storage', () => ({}));
jest.mock('@/store/account-actions', () => ({ requestAccountDeletion: jest.fn() }));
jest.mock('@/store/auth.store', () => ({}));

const profile = { dbName: 'account.db', serverUserId: '9007199254740993' };
const user: User = {
  id: profile.serverUserId,
  email: 'user@example.com',
  displayName: 'Người dùng',
  planType: 'FREE',
  canDeleteWithPassword: true,
};

test('cancel clears the confirmation password and never requests deletion', async () => {
  await render(<ProfileAccountActions user={user} profile={profile} logout={jest.fn()} />);

  await fireEvent.press(screen.getByRole('button', { name: 'Xóa tài khoản' }));
  await fireEvent.changeText(screen.getByLabelText('Mật khẩu hiện tại'), 'secret-password');
  await fireEvent.press(screen.getByRole('button', { name: 'Hủy' }));

  expect(screen.queryByLabelText('Mật khẩu hiện tại')).toBeNull();
  expect(requestAccountDeletion).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole('button', { name: 'Xóa tài khoản' }));
  expect(screen.getByLabelText('Mật khẩu hiện tại').props.value).toBe('');
});

test('OAuth-only profile explains that deletion awaits support and hides the password actions', async () => {
  await render(
    <ProfileAccountActions
      user={{ ...user, canDeleteWithPassword: false }}
      profile={profile}
      logout={jest.fn()}
    />,
  );

  expect(screen.queryByRole('button', { name: 'Xóa tài khoản' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Đổi mật khẩu' })).toBeNull();
  expect(screen.getByText(/đang chờ hỗ trợ/)).toBeTruthy();
});
