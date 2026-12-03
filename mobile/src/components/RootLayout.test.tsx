import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import RootLayout from '@/app/_layout';
import { recoverAccountDeletions } from '@/store/account-actions';
import { useAuthStore } from '@/store/auth.store';

jest.mock('expo-router', () => ({ ['Stack']: () => null }));
jest.mock('expo-status-bar', () => ({ ['StatusBar']: () => null }));
jest.mock('@/store/account-actions', () => ({ recoverAccountDeletions: jest.fn() }));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign(
    jest.fn(() => 'loading'),
    {
      getState: jest.fn(),
    },
  ),
}));

test('startup failure retries deletion recovery before reopening the stored session', async () => {
  const hydrate = jest.fn().mockRejectedValueOnce(new Error('disk')).mockResolvedValue(undefined);
  const recover = jest.mocked(recoverAccountDeletions);
  recover.mockResolvedValue(undefined);
  jest
    .mocked(useAuthStore.getState)
    .mockReturnValue({ hydrate } as unknown as ReturnType<typeof useAuthStore.getState>);
  const view = await render(<RootLayout />);
  await screen.findByText('Không thể mở dữ liệu trên thiết bị. Vui lòng thử lại.');
  await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
  await waitFor(() => expect(hydrate).toHaveBeenCalledTimes(2));
  expect(recover).toHaveBeenCalledTimes(2);
  expect(recover.mock.invocationCallOrder[1]).toBeLessThan(hydrate.mock.invocationCallOrder[1]);
  await view.unmount();
});
