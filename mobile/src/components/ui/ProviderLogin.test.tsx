import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { ProviderLogin } from './ProviderLogin';

const mockProviderLogin = jest.fn();
const mockGoogle = {
  configure: jest.fn(),
  hasPlayServices: jest.fn(),
  hasPreviousSignIn: jest.fn(),
  signOut: jest.fn(),
  signIn: jest.fn(),
};

jest.mock('@/config/env', () => ({ env: { googleWebClientId: 'test-client' } }));
jest.mock('expo-router', () => {
  const router = { replace: jest.fn() };
  return { router, useRouter: () => router };
});
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (select: (state: { providerLogin: typeof mockProviderLogin }) => unknown) =>
    select({ providerLogin: mockProviderLogin }),
}));
jest.mock('@/services/google-sign-in', () => ({
  loadGoogleSignIn: async () => ({
    GoogleSignin: mockGoogle,
    isSuccessResponse: (result: { type: string }) => result.type === 'success',
  }),
}));

beforeEach(() => {
  jest.resetAllMocks();
  jest.replaceProperty(Platform, 'OS', 'android');
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function pressGoogle() {
  await render(<ProviderLogin />);
  await fireEvent.press(screen.getByText('Tiếp tục với Google'));
}

test('Android waits for the previous Google account to sign out before selecting another', async () => {
  mockGoogle.hasPreviousSignIn.mockReturnValue(true);
  let finishSignOut!: () => void;
  mockGoogle.signOut.mockReturnValue(new Promise<void>((resolve) => (finishSignOut = resolve)));
  mockGoogle.signIn.mockResolvedValue({ type: 'success', data: { idToken: 'second-account' } });

  await pressGoogle();
  await waitFor(() => expect(mockGoogle.signOut).toHaveBeenCalledTimes(1));
  expect(mockGoogle.signIn).not.toHaveBeenCalled();
  finishSignOut();
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/(app)/(tabs)'));
  expect(mockProviderLogin).toHaveBeenCalledWith('google', 'second-account');
});

test('first sign-in skips sign-out and cancelling does not create a session', async () => {
  mockGoogle.hasPreviousSignIn.mockReturnValue(false);
  mockGoogle.signIn.mockResolvedValue({ type: 'cancelled' });

  await pressGoogle();
  await waitFor(() => expect(mockGoogle.signIn).toHaveBeenCalledTimes(1));
  expect(mockGoogle.signOut).not.toHaveBeenCalled();
  expect(mockProviderLogin).not.toHaveBeenCalled();
  expect(router.replace).not.toHaveBeenCalled();
});

test('a failed Google sign-out never signs the previous account back in', async () => {
  mockGoogle.hasPreviousSignIn.mockReturnValue(true);
  mockGoogle.signOut.mockRejectedValue(new Error('Google sign-out failed'));

  await pressGoogle();
  expect(await screen.findByText('Google sign-out failed')).toBeTruthy();
  expect(mockGoogle.signIn).not.toHaveBeenCalled();
  expect(mockProviderLogin).not.toHaveBeenCalled();
});
