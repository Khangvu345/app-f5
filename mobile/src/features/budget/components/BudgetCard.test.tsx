import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { HomeScreen } from '@/features/events/components/HomeScreen';
import { useHome } from '@/features/events/hooks/useHome';
import { getBudgetSummary } from '@/services/storage/budget-read';
import { saveBudget } from '@/services/storage/budget-write';
import { colors } from '@/theme';
import type { BudgetScope, BudgetSummary } from '@/types/budget';
import type { LocalProfile } from '@/types/local-storage';

import { BudgetCard } from './BudgetCard';

const profile: LocalProfile = { dbName: 'giftmate-profile-1.db', serverUserId: '101' };
let mockAuth: {
  status: 'authenticated' | 'guest';
  profile: LocalProfile;
  user: { id: string; planType: 'FREE' | 'PREMIUM' } | null;
};
const annual: BudgetScope = { type: 'ANNUAL', scopeYear: 2026 };
const event: BudgetScope = { type: 'EVENT', occurrenceId: '9007199254740993' };
const empty: BudgetSummary = {
  scope: annual,
  currency: 'VND',
  budgetAmountX100: null,
  actualSpendX100: '0',
  percent: null,
  alert: null,
  alertThresholdPercent: null,
};

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useFocusEffect(callback: () => (() => void) | void) {
    const { useEffect } = jest.requireActual('react');
    useEffect(callback, [callback]);
  },
}));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: typeof mockAuth) => unknown) => selector(mockAuth),
}));
jest.mock('@/features/events/hooks/useHome', () => ({ useHome: jest.fn() }));
jest.mock('@/features/events/api/event-detail.api', () => ({ setTaskDone: jest.fn() }));
jest.mock('@/services/storage/budget-read', () => ({ getBudgetSummary: jest.fn() }));
jest.mock('@/services/storage/budget-write', () => ({ saveBudget: jest.fn() }));
jest.mock('@/components/ui/Icon', () => ({ Icon: jest.fn().mockReturnValue(null) }));
jest.mock('@/features/events/components/QuickAddSheet', () => ({
  QuickAddSheet: jest.fn().mockReturnValue(null),
}));

beforeEach(() => {
  jest.resetAllMocks();
  mockAuth = { status: 'authenticated', profile, user: { id: '101', planType: 'FREE' } };
  jest.mocked(getBudgetSummary).mockResolvedValue(empty);
  jest.mocked(useHome).mockReturnValue({
    state: {
      status: 'ready',
      data: { today: '2026-12-01', next: null, upcoming: [], tasks: [] },
    },
    reload: jest.fn(),
  });
});

function home() {
  return (
    <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
      <HomeScreen />
    </SafeAreaInsetsContext.Provider>
  );
}

test('Home shows annual spending without an upcoming event or budget', async () => {
  jest.mocked(getBudgetSummary).mockResolvedValue({ ...empty, actualSpendX100: '30000000' });
  await render(home());
  expect(screen.getByText('Chưa có sự kiện sắp tới')).toBeTruthy();
  expect(screen.getByText('Đã chi 300.000đ. Chưa đặt ngân sách.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Đặt ngân sách' })).toBeTruthy();
  expect(getBudgetSummary).toHaveBeenCalledWith({ profile, scope: annual });
});

test('Free can set an annual budget with the default warning threshold', async () => {
  jest.mocked(saveBudget).mockResolvedValue({
    budgetId: '1',
    scope: annual,
    currency: 'VND',
    amountX100: '50000000',
    alertThresholdPercent: 80,
  });
  await render(home());
  await fireEvent.press(screen.getByRole('button', { name: 'Đặt ngân sách' }));
  await fireEvent.changeText(screen.getByLabelText('Số tiền ngân sách'), '500.000');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu ngân sách' }));
  expect(saveBudget).toHaveBeenCalledWith({
    profile,
    scope: annual,
    currency: 'VND',
    amountX100: '50000000',
    alertThresholdPercent: 80,
  });
});

test('rerendering the same scope preserves an open budget editor', async () => {
  const view = await render(<BudgetCard scope={{ type: 'ANNUAL', scopeYear: 2026 }} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Đặt ngân sách' }));
  await fireEvent.changeText(screen.getByLabelText('Số tiền ngân sách'), '1200');
  await view.rerender(<BudgetCard scope={{ type: 'ANNUAL', scopeYear: 2026 }} />);
  expect(screen.getByLabelText('Số tiền ngân sách').props.value).toBe('1200');
  expect(getBudgetSummary).toHaveBeenCalledTimes(1);
});

test.each([
  { actualSpendX100: '39999900', percent: 79.9, alert: false },
  { actualSpendX100: '40000000', percent: 80, alert: true },
])(
  'Home uses the SQLite warning flag at $percent%',
  async ({ percent, alert, actualSpendX100 }) => {
    jest.mocked(getBudgetSummary).mockResolvedValue({
      ...empty,
      actualSpendX100,
      budgetAmountX100: '50000000',
      alertThresholdPercent: 80,
      percent,
      alert,
    });
    await render(home());
    const gauge = screen.getByLabelText(`Đã chi ${percent}% ngân sách năm`);
    const fill = gauge.children[0];
    expect(typeof fill === 'object' && StyleSheet.flatten(fill.props.style).backgroundColor).toBe(
      alert ? colors.danger : colors.primary,
    );
    expect(Boolean(screen.queryByRole('alert'))).toBe(alert);
  },
);

test('a guest sees an invitation and the previous account spending is cleared', async () => {
  jest.mocked(getBudgetSummary).mockResolvedValue({ ...empty, actualSpendX100: '30000000' });
  const view = await render(home());
  expect(screen.getByText(/300.000đ/)).toBeTruthy();

  jest.mocked(getBudgetSummary).mockClear();
  mockAuth = {
    status: 'guest',
    profile: { dbName: 'giftmate-guest.db', serverUserId: null },
    user: null,
  };
  await view.rerender(home());
  expect(screen.queryByText(/300.000đ/)).toBeNull();
  expect(screen.queryByText('Ngân sách năm 2026')).toBeNull();
  expect(getBudgetSummary).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Đăng nhập để xem ngân sách' }));
  expect(router.push).toHaveBeenCalledWith('/(auth)/login');
});

test('Premium can set and edit a budget for the exact occurrence ID', async () => {
  mockAuth.user = { id: '101', planType: 'PREMIUM' };
  const saved = {
    ...empty,
    scope: event,
    currency: 'USD',
    budgetAmountX100: '999999999999999999',
    alertThresholdPercent: 63,
    percent: 0,
    alert: false,
  };
  jest
    .mocked(getBudgetSummary)
    .mockResolvedValueOnce({ ...empty, scope: event })
    .mockResolvedValue(saved);
  jest.mocked(saveBudget).mockResolvedValue({
    budgetId: '1',
    scope: event,
    currency: 'USD',
    amountX100: '999999999999999999',
    alertThresholdPercent: 63,
  });
  await render(<BudgetCard scope={event} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Đặt ngân sách' }));
  await fireEvent.changeText(
    screen.getByLabelText('Số tiền ngân sách'),
    '9.999.999.999.999.999,99',
  );
  await fireEvent.changeText(screen.getByLabelText('Mã tiền tệ'), 'usd');
  await fireEvent.changeText(screen.getByLabelText('Ngưỡng cảnh báo (%)'), '63');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu ngân sách' }));
  expect(saveBudget).toHaveBeenCalledWith({
    profile,
    scope: event,
    currency: 'USD',
    amountX100: '999999999999999999',
    alertThresholdPercent: 63,
  });
  await fireEvent.press(await screen.findByRole('button', { name: 'Sửa ngân sách' }));
  expect(screen.getByLabelText('Số tiền ngân sách').props.value).toBe('9999999999999999,99');
  expect(screen.getByLabelText('Mã tiền tệ').props.value).toBe('USD');
  expect(screen.getByLabelText('Ngưỡng cảnh báo (%)').props.value).toBe('63');
  await fireEvent.changeText(screen.getByLabelText('Ngưỡng cảnh báo (%)'), '');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu ngân sách' }));
  expect(saveBudget).toHaveBeenLastCalledWith(
    expect.objectContaining({ alertThresholdPercent: 80 }),
  );
});
