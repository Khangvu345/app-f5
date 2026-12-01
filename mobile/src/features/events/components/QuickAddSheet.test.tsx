import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { QuickAddSheet } from './QuickAddSheet';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/components/ui/Icon', () => ({ Icon: jest.fn().mockReturnValue(null) }));

test('recording a gift from quick add opens the new given-gift form', async () => {
  const close = jest.fn();
  await render(
    <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
      <QuickAddSheet isVisible onClose={close} />
    </SafeAreaInsetsContext.Provider>,
  );
  await fireEvent.press(screen.getByRole('button', { name: /Ghi nhận quà/ }));
  expect(close).toHaveBeenCalledTimes(1);
  expect(router.push).toHaveBeenCalledWith('/gifts/given');
});
