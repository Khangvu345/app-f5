import { fireEvent, render, screen } from '@testing-library/react-native';

import { adminApi } from '@/services/api/admin.api';

import { AdminLimits } from './AdminLimits';

jest.mock('@expo/vector-icons', () => ({
  Feather: jest.fn(),
  Ionicons: jest.fn(),
}));
jest.mock(
  'react-native-safe-area-context',
  () =>
    jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-router', () => ({
  usePathname: () => '/admin/limits',
  useFocusEffect(effect: () => void) {
    jest.requireActual('react').useEffect(effect, [effect]);
  },
}));
jest.mock('@/services/api/admin.api', () => ({
  adminApi: {
    config: jest.fn(),
    updateConfig: jest.fn(),
    limits: jest.fn(),
    stats: jest.fn(),
  },
}));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (select: (state: unknown) => unknown) =>
    select({ user: { id: '1', role: 'ADMIN' }, getSessionIdentity: () => 1 }),
}));

beforeEach(() => {
  jest.mocked(adminApi.stats).mockResolvedValue([]);
  jest.mocked(adminApi.limits).mockResolvedValue([]);
});

test('thiếu model thì không thể sửa giá', async () => {
  jest.mocked(adminApi.config).mockResolvedValue({ history: [] });
  await render(<AdminLimits />);
  expect(await screen.findByText('Chưa cấu hình model')).toBeTruthy();
  expect(screen.queryByText('Đặt đơn giá')).toBeNull();
});

test('lưu giá theo model và xem lịch sử người sửa', async () => {
  const model = 'gemini-test';
  const body = { model, inputUsdPerMillion: 0, outputUsdPerMillion: 1.25 };
  const current = {
    ...body,
    id: '2',
    createdBy: '1',
    effectiveAt: '2026-12-17T04:15:30Z',
  };
  jest.mocked(adminApi.config).mockResolvedValue({ model, history: [] });
  jest.mocked(adminApi.updateConfig).mockResolvedValue({
    model,
    current,
    history: [current],
  });

  await render(<AdminLimits />);
  await fireEvent.press(await screen.findByText('Đặt đơn giá'));
  await fireEvent.changeText(screen.getByPlaceholderText('Giá đầu vào'), '0');
  await fireEvent.changeText(
    screen.getByPlaceholderText('Giá đầu ra'),
    '1,25',
  );
  await fireEvent.press(screen.getByText('Lưu đơn giá'));
  expect(adminApi.updateConfig).toHaveBeenCalledWith(expect.anything(), body);
  await fireEvent.press(await screen.findByText('Lịch sử đơn giá (1)'));
  expect(screen.getByText('Admin #1')).toBeTruthy();
});
