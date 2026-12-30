import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import AccountSettingsScreen from '@/app/(app)/settings';
import { getBudgetSummary } from '@/services/storage/budget-read';
import {
  readLocalAccountSettings,
  saveLocalAccountSettings,
} from '@/services/storage/local-storage';

const mockProfile = {
  dbName: 'account.db',
  serverUserId: '9007199254740993',
};

const mockUser = {
  id: '9007199254740993',
  email: 'test@example.com',
  displayName: 'Lan Anh',
  planType: 'FREE' as const,
  canDeleteWithPassword: true,
};

const savedSettings = {
  timezone: 'Asia/Ho_Chi_Minh',
  language: 'vi',
  currency: 'VND',
  remindersEnabled: true,
  reminderTime: '08:00',
  notificationPrivacy: true,
};

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
  },
  useFocusEffect(effect: () => void | (() => void)) {
    jest.requireActual('react').useEffect(effect, [effect]);
  },
}));

jest.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({
      profile: mockProfile,
      user: mockUser,
      logout: jest.fn(),
    }),
}));

jest.mock('@/services/storage/budget-read', () => ({
  getBudgetSummary: jest.fn(),
}));

jest.mock('@/services/storage/local-storage', () => ({
  readLocalAccountSettings: jest.fn(),
  saveLocalAccountSettings: jest.fn(),
}));

jest.mock('@/features/notifications/api/reminders.api', () => ({
  refreshProfileReminderPrivacy: jest.fn(),
  setProfileRemindersEnabled: jest.fn(),
}));

jest.mock('@/components/ui/Screen', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  return {
    ['Screen']: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, null, children),
  };
});

jest.mock('@/components/ui/Header', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');

  return {
    ['Header']: ({ title }: { title: string }) => React.createElement(Text, null, title),
  };
});

jest.mock('@/components/ui/Loading', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');

  return {
    ['Loading']: () => React.createElement(Text, null, 'Loading'),
  };
});

jest.mock('@/components/ui/Button', () => {
  const React = jest.requireActual('react');
  const { Pressable, Text } = jest.requireActual('react-native');

  return {
    ['Button']: ({
      title,
      onPress,
      disabled,
    }: {
      title: string;
      onPress: () => void;
      disabled?: boolean;
    }) =>
      React.createElement(
        Pressable,
        {
          accessibilityRole: 'button',
          accessibilityState: { disabled: Boolean(disabled) },
          disabled,
          onPress,
        },
        React.createElement(Text, null, title),
      ),
  };
});

jest.mock('@/features/account/components/ProfileDataActions', () => ({
  ['ProfileDataActions']: () => null,
}));

beforeEach(() => {
  jest.clearAllMocks();

  jest.mocked(readLocalAccountSettings).mockResolvedValue(savedSettings);
  jest.mocked(saveLocalAccountSettings).mockResolvedValue(undefined);
  jest.mocked(getBudgetSummary).mockRejectedValue(new Error('Budget unavailable'));
});

test('vẫn lưu được cài đặt và giữ nguyên cấu hình khi tải ngân sách thất bại', async () => {
  const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

  await render(<AccountSettingsScreen />);

  await waitFor(() => {
    expect(getBudgetSummary).toHaveBeenCalled();
  });

  await waitFor(() => {
    expect(screen.getByText(/Không tải được ngân sách/)).toBeTruthy();
  });

  await fireEvent.changeText(screen.getByLabelText('Tiền tệ'), 'USD');

  await fireEvent.press(screen.getByRole('button', { name: 'Lưu cài đặt' }));

  await waitFor(() => {
    expect(saveLocalAccountSettings).toHaveBeenCalledWith(mockProfile, {
      ...savedSettings,
      currency: 'USD',
    });
  });

  expect(saveLocalAccountSettings).toHaveBeenCalledTimes(1);
  expect(alertSpy).toHaveBeenCalled();

  alertSpy.mockRestore();
});
