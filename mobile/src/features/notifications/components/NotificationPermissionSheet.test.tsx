import { render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { NotificationPermissionSheet } from './NotificationPermissionSheet';

jest.mock('@/components/ui/Icon', () => ({ Icon: jest.fn() }));

const insets = { top: 0, right: 0, bottom: 0, left: 0 };

const baseProps = {
  isVisible: true,
  eventTitle: 'Sinh nhật Mẹ',
  permission: { status: 'undetermined', canAskAgain: true } as never,
  isPrivate: true,
  onPrivateChange: jest.fn(),
  onEnable: jest.fn(),
  onOpenSettings: jest.fn(),
  onDismiss: jest.fn(),
};

test('khách dùng copy nhắc của khách, không hứa 4 mức nhắc', async () => {
  await render(
    <SafeAreaInsetsContext.Provider value={insets}>
      <NotificationPermissionSheet {...baseProps} isGuest />
    </SafeAreaInsetsContext.Provider>,
  );

  expect(screen.getByText(/trong lượt nhắc còn lại của khách/)).toBeOnTheScreen();
  expect(screen.queryByText(/nhắc trước 14, 7, 3, 1 ngày và đúng ngày/)).not.toBeOnTheScreen();
});

test('người đã đăng nhập thấy copy đầy đủ', async () => {
  await render(
    <SafeAreaInsetsContext.Provider value={insets}>
      <NotificationPermissionSheet {...baseProps} />
    </SafeAreaInsetsContext.Provider>,
  );

  expect(screen.getByText(/nhắc trước 14, 7, 3, 1 ngày và đúng ngày/)).toBeOnTheScreen();
});
