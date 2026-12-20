import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { apiClient } from '@/services/api/client';
import { ApiError } from '@/utils/api-error';

import { ForgotPasswordScreen } from './ForgotPasswordScreen';

jest.mock('expo-router', () => ({ router: { dismissTo: jest.fn() } }));
jest.mock('@/components/ui/Icon', () => ({ ['Icon']: () => null }));
jest.mock('@/services/api/client', () => ({
  apiClient: { post: jest.fn() },
}));

const post = jest.mocked(apiClient.post);
const email = 'reset@example.invalid';

async function press(name: string) {
  await fireEvent.press(screen.getByRole('button', { name }));
}

async function fill(label: string, value: string) {
  await fireEvent.changeText(screen.getByLabelText(label), value);
}

async function start() {
  await render(<ForgotPasswordScreen />);
  await fill('Email', ` ${email} `);
  await press('Gửi mã');
}

beforeEach(() => {
  jest.clearAllMocks();
  post.mockResolvedValue({ data: null });
});

test('giữ số 0 đầu mã và chỉ trở về đăng nhập sau khi đổi thành công', async () => {
  await start();
  expect(
    screen.getByText(/có mật khẩu GiftMate.*Tiếp tục với Google/),
  ).toBeOnTheScreen();
  expect(post).toHaveBeenCalledWith(
    '/auth/forgot-password',
    { email },
    { skipSession: true },
  );
  await fill('Mã xác nhận', '01234567');
  await fill('Mật khẩu mới', 'hoa-hong-xanh');
  await fill('Xác nhận mật khẩu mới', 'hoa-hong-xanh');
  await press('Đặt lại mật khẩu');
  expect(post).toHaveBeenLastCalledWith(
    '/auth/reset-password',
    { email, code: '01234567', newPassword: 'hoa-hong-xanh' },
    { skipSession: true },
  );
  expect(screen.getByText('Đã đổi mật khẩu')).toBeTruthy();
  await press('Quay lại đăng nhập');
  expect(router.dismissTo).toHaveBeenCalledWith('/login');
});

test('chặn gửi lại sớm, mật khẩu quá 72 byte và xác nhận khác nhau', async () => {
  await start();
  await fireEvent.press(screen.getByText(/Gửi lại mã sau/));
  await fill('Mã xác nhận', '01234567');
  await fill('Mật khẩu mới', 'ế'.repeat(25));
  await press('Đặt lại mật khẩu');
  expect(screen.getByText(/vượt quá 72 byte/)).toBeTruthy();
  await fill('Mật khẩu mới', 'hoa-hong-xanh');
  await press('Đặt lại mật khẩu');
  expect(screen.getByText(/không khớp/)).toBeTruthy();
  expect(post).toHaveBeenCalledTimes(1);
});

test('giữ bước nhập email nếu chưa cấu hình SMTP', async () => {
  post.mockRejectedValueOnce(new ApiError('Chưa bật gửi thư.', 503));
  await start();
  expect(screen.getByText('Chưa bật gửi thư.')).toBeTruthy();
  expect(screen.queryByLabelText('Mã xác nhận')).toBeNull();
});
