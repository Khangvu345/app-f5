import type * as GoogleNative from '@react-native-google-signin/google-signin';
import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';

import { env } from '@/config/env';
import { ApiError } from '@/utils/api-error';

import { authApi } from './api/auth.api';

const PLAY_SERVICES_ERROR = 'Hãy cài đặt hoặc cập nhật Dịch vụ Google Play rồi thử lại.';
const CLIENT_ID = /^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/;

export function googleUnavailableReason(): string | null {
  if (isRunningInExpoGo()) {
    return 'Expo Go không hỗ trợ đăng nhập Google. Hãy dùng bản cài đặt GiftMate hoặc đăng nhập bằng email.';
  }
  if (Platform.OS === 'ios' && !CLIENT_ID.test(env.googleIosClientId)) {
    return 'Bản iOS này chưa cấu hình đăng nhập Google.';
  }
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    return 'Đăng nhập Google chỉ có trên ứng dụng Android và iOS.';
  }
  return null;
}

function loadGoogleSignIn(): typeof GoogleNative {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Eager native imports crash Expo Go at startup.
    return require('@react-native-google-signin/google-signin');
  } catch {
    throw new ApiError('Bản cài đặt này thiếu hỗ trợ Google. Hãy cập nhật ứng dụng.');
  }
}

/** Only the ID token goes to GiftMate. Cancellation leaves the local guest profile untouched. */
export async function requestGoogleIdToken(): Promise<string | null> {
  const unavailable = googleUnavailableReason();
  if (unavailable) throw new ApiError(unavailable);

  const webClientId = env.googleWebClientId || (await authApi.googleConfig())?.webClientId;
  if (typeof webClientId !== 'string' || !CLIENT_ID.test(webClientId)) {
    throw new ApiError(
      'Cấu hình đăng nhập Google không hợp lệ.',
      undefined,
      'OAUTH_NOT_CONFIGURED',
    );
  }

  const { GoogleSignin, isSuccessResponse, statusCodes } = loadGoogleSignIn();

  try {
    GoogleSignin.configure({
      webClientId,
      ...(Platform.OS === 'ios' ? { iosClientId: env.googleIosClientId } : {}),
    });
    if (Platform.OS === 'android') {
      const isAvailable = await GoogleSignin.hasPlayServices({
        showPlayServicesUpdateDialog: true,
      });
      if (!isAvailable) throw new ApiError(PLAY_SERVICES_ERROR);
    }
    // An explicit login must allow switching accounts after logout on a shared device.
    if (GoogleSignin.hasPreviousSignIn()) await GoogleSignin.signOut();
    const result = await GoogleSignin.signIn();
    if (!isSuccessResponse(result)) return null;
    const idToken = result.data.idToken?.trim();
    if (!idToken) throw new ApiError('Không nhận được thông tin đăng nhập Google.');
    return idToken;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
    if (code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      throw new ApiError(PLAY_SERVICES_ERROR);
    }
    if (Platform.OS === 'android' && (code === '10' || code === 10 || code === 'DEVELOPER_ERROR')) {
      throw new ApiError(
        'Cấu hình Google không khớp. Cần kiểm tra mã ứng dụng Android và SHA-1 của bản cài.',
      );
    }
    throw new ApiError('Không thể đăng nhập Google. Vui lòng thử lại hoặc đăng nhập bằng email.');
  }
}
