import { Stack } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import RootLayout from '@/app/_layout';
import Index from '@/app/index';
import { useAuthStore } from '@/store/auth.store';

jest.mock('@expo-google-fonts/be-vietnam-pro', () => ({}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-status-bar', () => ({ ['StatusBar']: () => null }));
jest.mock('@/services/storage/session-storage', () => ({
  sessionStorage: { get: async () => null },
}));
jest.mock('@/store/account-actions', () => ({ recoverAccountDeletions: jest.fn() }));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: jest.requireActual('zustand').create(() => ({
    status: 'guest',
    user: null,
    hydrate: async () => undefined,
  })),
}));

function NestedLayout() {
  return <Stack />;
}

function page(label: string) {
  return function TestPage() {
    return <Text>{label}</Text>;
  };
}

test('đổi từ Khám phá sang Admin và đăng xuất không điều hướng lại nhóm đã khóa', async () => {
  await renderRouter(
    {
      _layout: RootLayout,
      index: Index,
      '(app)/_layout': NestedLayout,
      '(app)/(tabs)/index': page('Trang chủ'),
      '(app)/(tabs)/discover': page('Khám phá'),
      'admin/_layout': NestedLayout,
      'admin/index': page('Quản trị'),
      '(auth)/_layout': NestedLayout,
      '(auth)/login': page('Đăng nhập'),
    },
    { initialUrl: '/discover' },
  );
  await screen.findByText('Khám phá');
  await act(async () => {
    useAuthStore.setState({
      status: 'authenticated',
      user: { role: 'ADMIN' } as ReturnType<typeof useAuthStore.getState>['user'],
    });
  });
  await screen.findByText('Quản trị');
  await act(async () => {
    useAuthStore.setState({ status: 'locked', user: null });
  });
  await screen.findByText('Đăng nhập');
  expect(screen.queryByText('Quản trị')).toBeNull();
});
