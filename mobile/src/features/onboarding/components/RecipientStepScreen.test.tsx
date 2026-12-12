import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { useOnboardingStore } from '../store/onboarding.store';

import { RecipientStepScreen } from './RecipientStepScreen';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canDismiss: jest.fn() },
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
}));
// Icon dùng font của @expo/vector-icons, không nạp được trong Jest nên thay bằng component rỗng.
jest.mock('@/components/ui/Icon', () => {
  const icon = (): null => null;
  return { Icon: icon };
});
jest.mock('../api/onboarding.api', () => ({ saveOnboarding: jest.fn() }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual<{ View: unknown }>('react-native');
  return { SafeAreaView: View };
});

const INITIAL = useOnboardingStore.getState();

beforeEach(() => {
  jest.mocked(router.push).mockReset();
  useOnboardingStore.setState(INITIAL, true);
});

test('shows an error under the name field and stays on step 1 when the name is empty', async () => {
  await render(<RecipientStepScreen />);

  await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục' }));

  expect(screen.getByText('Hãy nhập tên hoặc cách gọi.')).toBeTruthy();
  expect(router.push).not.toHaveBeenCalled();
});

test('goes to step 2 with the typed name and chosen relationship', async () => {
  await render(<RecipientStepScreen />);

  await fireEvent.changeText(screen.getByPlaceholderText('VD: Mẹ, Minh Anh, Cô Lan'), 'Mẹ');
  await fireEvent.press(screen.getByRole('button', { name: 'Gia đình' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục' }));

  expect(router.push).toHaveBeenCalledWith('/onboarding/occasion');
  expect(useOnboardingStore.getState()).toMatchObject({ name: 'Mẹ', relationship: 'FAMILY' });
});
