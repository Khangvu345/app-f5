import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';

import { DraftRecipientBanner } from './DraftRecipientBanner';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<{
    useEffect: (effect: () => void, deps: unknown[]) => void;
  }>('react');
  return {
    router: { push: jest.fn() },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn() }));

beforeEach(() => {
  jest.resetAllMocks();
});

test('renders nothing when there is no draft', async () => {
  jest.mocked(SecureStore.getItemAsync).mockResolvedValue(null);

  await render(<DraftRecipientBanner />);

  expect(screen.queryByText('Hồ sơ nháp chưa được tạo')).toBeNull();
});

test('shows the draft name and opens the completion screen', async () => {
  jest
    .mocked(SecureStore.getItemAsync)
    .mockResolvedValue(JSON.stringify({ name: 'Mẹ', relationship: null, occasion: null }));

  await render(<DraftRecipientBanner />);

  expect(await screen.findByText(/Thêm ngày sinh của Mẹ/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Thêm ngày sinh' }));
  expect(router.push).toHaveBeenCalledWith('/recipients/complete-draft');
});
