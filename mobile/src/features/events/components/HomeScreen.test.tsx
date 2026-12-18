import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { getAnnualBudget } from '@/features/budget/api/budget.api';

import { listTasksDue } from '../api/event-detail.api';
import { countActiveEvents, listOccurrencesBetween } from '../api/events.api';
import { parseYmd, todayVn } from '../utils/dates';

import { HomeScreen } from './HomeScreen';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect(effect: () => void | (() => void)) {
    jest.requireActual('react').useEffect(effect, [effect]);
  },
}));
jest.mock('@/components/ui/Icon', () => ({ Icon: jest.fn() }));
jest.mock('@/features/budget/api/budget.api', () => ({ getAnnualBudget: jest.fn() }));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign((select: (state: typeof mockState) => unknown) => select(mockState), {
    getState: () => mockState,
  }),
}));
jest.mock('../api/event-detail.api', () => ({ listTasksDue: jest.fn() }));
jest.mock('../api/events.api', () => ({
  countActiveEvents: jest.fn(),
  listOccurrencesBetween: jest.fn(),
}));

const profile = { dbName: 'account.db', serverUserId: '9007199254740993' };
const mockPush = jest.fn();
const mockState = { profile };

test('Hôm nay vẫn tải và hiển thị ngân sách năm khi lịch không có lần diễn ra sắp tới', async () => {
  jest.mocked(listOccurrencesBetween).mockResolvedValue([]);
  jest.mocked(listTasksDue).mockResolvedValue([]);
  jest.mocked(countActiveEvents).mockResolvedValue(1);
  jest.mocked(getAnnualBudget).mockResolvedValue({
    amount: 500_000,
    spent: 300_000,
    budgetAmountX100: '50000000',
    actualSpendX100: '30000000',
    percent: 60,
    alert: false,
  });

  await render(
    <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
      <HomeScreen />
    </SafeAreaInsetsContext.Provider>,
  );

  expect(await screen.findByText('Chưa có sự kiện sắp tới')).toBeOnTheScreen();
  expect(screen.getByText('Đã chi 300.000đ / 500.000đ')).toBeOnTheScreen();
  expect(getAnnualBudget).toHaveBeenCalledWith(profile, parseYmd(todayVn()).year);
  await fireEvent.press(screen.getByRole('button', { name: 'Mở thống kê ngân sách' }));
  expect(mockPush).toHaveBeenCalledWith('/(app)/statistics');
});
