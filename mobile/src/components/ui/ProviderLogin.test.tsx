import { GoogleSignin, type SignInResponse } from '@react-native-google-signin/google-signin';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { isRunningInExpoGo } from 'expo';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import LoginScreen from '@/app/(auth)/login';
import RegisterScreen from '@/app/(auth)/register';
import { env } from '@/config/env';
import { apiClient } from '@/services/api/client';
import { linkGuestProfile, openGuestProfile } from '@/services/storage/local-storage';
import { sessionStorage } from '@/services/storage/session-storage';
import { useAuthStore } from '@/store/auth.store';
import { ApiError } from '@/utils/api-error';

import { ProviderLogin } from './ProviderLogin';

jest.mock('./Icon', () => ({ ['Icon']: () => null }));
jest.mock('expo', () => ({ ...jest.requireActual('expo'), isRunningInExpoGo: jest.fn() }));
jest.mock('expo-router', () => ({
  ['Link']: jest.requireActual('react-native').Text,
  router: { replace: jest.fn() },
}));
jest.mock('@react-native-google-signin/google-signin', () => ({
  ['GoogleSignin']: {
    configure: jest.fn(),
    hasPlayServices: jest.fn(),
    hasPreviousSignIn: jest.fn(),
    signIn: jest.fn(),
    signOut: jest.fn(),
  },
  isSuccessResponse: (result: SignInResponse) => result.type === 'success',
  statusCodes: { PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE' },
}));
jest.mock('@/services/storage/local-storage', () => ({
  openGuestProfile: jest.fn(),
  linkGuestProfile: jest.fn(),
}));
jest.mock('@/services/storage/session-storage', () => ({
  sessionStorage: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));

const google = jest.mocked(GoogleSignin);
const storage = jest.mocked(sessionStorage);
const guest = { serverUserId: null, dbName: 'guest.db' };
const user = {
  id: '9007199254740993',
  displayName: 'Bạn A',
  email: 'a@example.com',
  planType: 'FREE',
  canDeleteWithPassword: false,
};
const account = { serverUserId: user.id, dbName: 'account.db' };
const webClientId = '123-web.apps.googleusercontent.com';
const iosClientId = '123-ios.apps.googleusercontent.com';
const googleResult = {
  type: 'success',
  data: {
    user: {
      id: 'sub',
      name: null,
      email: 'a@example.com',
      photo: null,
      givenName: null,
      familyName: null,
    },
    scopes: [],
    idToken: 'google-id-token',
    serverAuthCode: null,
  },
} satisfies SignInResponse;

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.replaceProperty(env, 'googleWebClientId', '');
  jest.replaceProperty(env, 'googleIosClientId', '');
  jest.mocked(isRunningInExpoGo).mockReturnValue(false);
  google.hasPlayServices.mockResolvedValue(true);
  google.signIn.mockResolvedValue(googleResult);
  jest.spyOn(apiClient, 'get').mockResolvedValue({ data: { webClientId } });
  jest.spyOn(apiClient, 'post').mockResolvedValue({
    data: {
      accessToken: `header.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url')}.signature`,
      refreshToken: 'app-refresh',
      tokenType: 'Bearer',
      expiresIn: 300,
      user,
    },
  });
  jest.mocked(linkGuestProfile).mockResolvedValue(account);
  jest.mocked(openGuestProfile).mockResolvedValue(guest);
  storage.set.mockImplementation(async (session) => {
    storage.get.mockResolvedValue(session);
  });
  storage.clear.mockImplementation(async () => {
    storage.get.mockResolvedValue(null);
  });
  useAuthStore.setState({ status: 'guest', user: null, profile: guest, pendingLink: false });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllTimers();
  jest.useRealTimers();
});

async function pressGoogle() {
  await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục với Google' }));
}

test.each([LoginScreen, RegisterScreen])(
  '%p hiển thị Apple bị khóa và đăng nhập Google bằng cấu hình từ backend',
  async (Screen) => {
    await render(<Screen />);
    const apple = screen.getByRole('button', { name: /Apple/ });
    expect(apple).toBeDisabled();
    await fireEvent.press(apple);
    expect(apiClient.get).not.toHaveBeenCalled();
    expect(apiClient.post).not.toHaveBeenCalled();

    if (Screen === RegisterScreen) {
      expect(screen.getByRole('button', { name: /Google/ })).toBeDisabled();
      await fireEvent.press(screen.getByRole('checkbox'));
    }
    await pressGoogle();

    expect(apiClient.get).toHaveBeenCalledWith('/auth/oauth/google/config', { skipSession: true });
    expect(google.hasPlayServices).toHaveBeenCalledWith({ showPlayServicesUpdateDialog: true });
    expect(google.configure).toHaveBeenCalledWith(expect.objectContaining({ webClientId }));
    expect(google.signOut).not.toHaveBeenCalled();
    expect(apiClient.post).toHaveBeenCalledTimes(1);
    expect(apiClient.post).toHaveBeenCalledWith(
      '/auth/oauth/google',
      { idToken: 'google-id-token' },
      { skipSession: true },
    );
    expect(linkGuestProfile).toHaveBeenCalledWith(user.id, guest, {
      email: user.email,
      isRegistration: false,
    });
    expect(await storage.get()).toMatchObject({
      user,
      refreshToken: 'app-refresh',
      pendingLink: false,
    });
    expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', profile: account });
    expect(router.replace).toHaveBeenCalledWith('/(app)/(tabs)');
    await useAuthStore.getState().logout();
    expect(apiClient.post).toHaveBeenLastCalledWith(
      '/auth/logout',
      { refreshToken: 'app-refresh' },
      expect.anything(),
    );
    expect(await storage.get()).toBeNull();
    expect(useAuthStore.getState().profile).toEqual(guest);
  },
);

test('iOS dùng cấu hình riêng, bỏ lựa chọn cũ và cho phép hủy mà không đổi hồ sơ', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest.replaceProperty(env, 'googleWebClientId', webClientId);
  jest.replaceProperty(env, 'googleIosClientId', iosClientId);
  google.hasPreviousSignIn.mockReturnValue(true);
  google.signIn.mockResolvedValue({ type: 'cancelled', data: null });
  await render(<ProviderLogin />);
  await pressGoogle();

  expect(apiClient.get).not.toHaveBeenCalled();
  expect(google.configure).toHaveBeenCalledWith({ webClientId, iosClientId });
  expect(google.hasPlayServices).not.toHaveBeenCalled();
  expect(google.signOut).toHaveBeenCalledTimes(1);
  expect(apiClient.post).not.toHaveBeenCalled();
  expect(storage.set).not.toHaveBeenCalled();
  expect(router.replace).not.toHaveBeenCalled();
  expect(useAuthStore.getState().profile).toEqual(guest);
});

test.each(
  (['ios', 'android'] as const).flatMap((platform) => [
    { platform, screenName: 'Đăng nhập', component: LoginScreen, path: '/auth/login' },
    { platform, screenName: 'Đăng ký', component: RegisterScreen, path: '/auth/register' },
  ]),
)(
  'Expo Go • $platform • $screenName giữ email hoạt động, không gọi Google hay Apple',
  async ({ platform, screenName, component: Screen, path }) => {
    jest.replaceProperty(Platform, 'OS', platform);
    jest.replaceProperty(env, 'googleIosClientId', iosClientId);
    jest.mocked(isRunningInExpoGo).mockReturnValue(true);
    jest.replaceProperty(env, 'googleWebClientId', webClientId);
    await render(<Screen />);
    expect(screen.getByText(/Expo Go/)).toBeOnTheScreen();
    const googleButton = screen.getByRole('button', { name: /Google/ });
    const appleButton = screen.getByRole('button', { name: /Apple/ });
    expect(googleButton).toBeDisabled();
    expect(appleButton).toBeDisabled();
    await fireEvent.press(googleButton);
    await fireEvent.press(appleButton);
    expect(google.configure).not.toHaveBeenCalled();
    expect(google.signIn).not.toHaveBeenCalled();
    expect(apiClient.get).not.toHaveBeenCalled();
    expect(apiClient.post).not.toHaveBeenCalled();

    const displayName = screen.queryByLabelText('Họ và tên');
    if (displayName) await fireEvent.changeText(displayName, user.displayName);
    await fireEvent.changeText(screen.getByLabelText('Email'), user.email);
    await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'password123');
    if (displayName) {
      await fireEvent.press(screen.getByRole('button', { name: screenName }));
      expect(apiClient.post).not.toHaveBeenCalled();
      expect(screen.getByText(/Vui lòng đồng ý/)).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('checkbox'));
    }
    await fireEvent.press(screen.getByRole('button', { name: screenName }));
    expect(apiClient.post).toHaveBeenCalledTimes(1);
    expect(apiClient.post).toHaveBeenCalledWith(
      path,
      {
        email: user.email,
        password: 'password123',
        ...(displayName ? { displayName: user.displayName } : {}),
      },
      { skipSession: true },
    );
    expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', profile: account });
    expect(router.replace).toHaveBeenCalledWith('/(app)/(tabs)');
  },
);

test('chặn Google trên iOS chưa đăng ký callback', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  await render(<ProviderLogin />);
  expect(screen.getByRole('button', { name: /Google/ })).toBeDisabled();
  await pressGoogle();
  expect(google.configure).not.toHaveBeenCalled();
  expect(apiClient.get).not.toHaveBeenCalled();
});

test('giữ hồ sơ khách khi Google trùng tài khoản email', async () => {
  jest
    .mocked(apiClient.post)
    .mockRejectedValue(
      new ApiError('Dùng phương thức đăng nhập ban đầu.', 409, 'EMAIL_ALREADY_USED'),
    );
  await render(<ProviderLogin />);
  await pressGoogle();
  expect(screen.getByText(/phương thức đăng nhập ban đầu/)).toBeOnTheScreen();
  expect(useAuthStore.getState().profile).toEqual(guest);
  expect(linkGuestProfile).not.toHaveBeenCalled();
  expect(storage.set).not.toHaveBeenCalled();
  expect(router.replace).not.toHaveBeenCalled();
});

test('không dùng Web client ID sai định dạng từ backend', async () => {
  jest.mocked(apiClient.get).mockResolvedValue({ data: { webClientId: 'invalid' } });
  await render(<ProviderLogin />);
  await pressGoogle();
  expect(screen.getByText(/cấu hình/)).toBeOnTheScreen();
  expect(google.signIn).not.toHaveBeenCalled();
  expect(apiClient.post).not.toHaveBeenCalled();
});

test('báo lỗi cấu hình khi máy chủ trả 503 và giữ nguyên hồ sơ', async () => {
  jest
    .mocked(apiClient.get)
    .mockRejectedValue(new ApiError('Chưa cấu hình', 503, 'OAUTH_NOT_CONFIGURED'));
  await render(<ProviderLogin />);
  await pressGoogle();
  expect(screen.getByText(/cấu hình/)).toBeOnTheScreen();
  expect(google.signIn).not.toHaveBeenCalled();
  expect(storage.set).not.toHaveBeenCalled();
});

test('không gửi token trống hoặc chuyển màn khi SDK thiếu ID token', async () => {
  google.signIn.mockResolvedValue({
    type: 'success',
    data: { ...googleResult.data, idToken: null },
  });
  await render(<ProviderLogin />);
  await pressGoogle();
  expect(screen.getByText(/Không nhận được/)).toBeOnTheScreen();
  expect(apiClient.post).not.toHaveBeenCalled();
  expect(router.replace).not.toHaveBeenCalled();
});

test('dừng trước khi mở đăng nhập nếu thiếu dịch vụ Google Play', async () => {
  google.hasPlayServices.mockResolvedValue(false);
  await render(<ProviderLogin />);
  await pressGoogle();
  expect(screen.getByText(/Google Play/)).toBeOnTheScreen();
  expect(google.signIn).not.toHaveBeenCalled();
  expect(apiClient.post).not.toHaveBeenCalled();
});

test.each(['10', 10, 'DEVELOPER_ERROR'])(
  'Google báo lỗi chữ ký Android %p, không hiển thị lỗi gốc của SDK',
  async (code) => {
    google.signIn.mockRejectedValue(Object.assign(new Error('native details'), { code }));
    await render(<ProviderLogin />);
    await pressGoogle();
    expect(screen.getByText(/SHA-1/)).toBeOnTheScreen();
    expect(screen.queryByText('native details')).toBeNull();
    expect(apiClient.post).not.toHaveBeenCalled();
  },
);

test('phản hồi OAuth rỗng không được coi là người dùng chủ động hủy', async () => {
  jest.mocked(apiClient.post).mockResolvedValue({ data: null });
  await render(<ProviderLogin />);
  await pressGoogle();
  expect(screen.getByText(/Phiên đăng nhập không hợp lệ/)).toBeOnTheScreen();
  expect(router.replace).not.toHaveBeenCalled();
  expect(storage.set).not.toHaveBeenCalled();
});
