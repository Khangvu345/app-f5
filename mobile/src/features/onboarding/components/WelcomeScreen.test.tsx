import { fireEvent, render, screen } from '@testing-library/react-native';

import { useOnboardingFlow } from '../hooks/useOnboardingFlow';

import { WelcomeScreen } from './WelcomeScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual<{ View: unknown }>('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
jest.mock('../hooks/useOnboardingFlow', () => ({ useOnboardingFlow: jest.fn() }));
let mockStatus = 'guest';
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { status: string }) => unknown) =>
    selector({ status: mockStatus }),
}));

const openLogin = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(useOnboardingFlow).mockReturnValue({
    openLogin,
    skip: jest.fn(),
  } as unknown as ReturnType<typeof useOnboardingFlow>);
});

test('offers login to a guest', async () => {
  mockStatus = 'guest';
  await render(<WelcomeScreen />);

  await fireEvent.press(screen.getByRole('button', { name: 'Tôi đã có tài khoản' }));

  expect(openLogin).toHaveBeenCalled();
});

test('hides the login link from a user who is already signed in', async () => {
  mockStatus = 'authenticated';
  await render(<WelcomeScreen />);

  expect(screen.queryByText('Tôi đã có tài khoản')).toBeNull();
  expect(screen.getByRole('button', { name: 'Bắt đầu – thêm người đầu tiên' })).toBeTruthy();
});
