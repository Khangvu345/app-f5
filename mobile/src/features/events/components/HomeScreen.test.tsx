import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { getAnnualBudget } from '@/features/budget/api/budget.api';
import { countActiveRecipients } from '@/features/recipients/api/recipients.api';

import { listTasksDue, setTaskDone } from '../api/event-detail.api';
import { countActiveEvents, listOccurrencesBetween } from '../api/events.api';
import { parseYmd, todayVn } from '../utils/dates';

import { HomeScreen } from './HomeScreen';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  router: { push: (...args: unknown[]) => mockPush(...args) },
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
jest.mock('../api/event-detail.api', () => ({ listTasksDue: jest.fn(), setTaskDone: jest.fn() }));
jest.mock('@/features/recipients/api/recipients.api', () => ({ countActiveRecipients: jest.fn() }));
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

  expect(await screen.findByText('Chưa có dịp nào sắp tới')).toBeOnTheScreen();
  expect(screen.getByText('Đã chi 300.000đ / 500.000đ')).toBeOnTheScreen();
  expect(getAnnualBudget).toHaveBeenCalledWith(profile, parseYmd(todayVn()).year);
  await fireEvent.press(screen.getByRole('button', { name: 'Mở thống kê ngân sách' }));
  expect(mockPush).toHaveBeenCalledWith('/(app)/statistics');
});

test('Bắt đầu nhanh đếm đúng tiến độ thật và mở đúng màn khi chạm', async () => {
  jest.mocked(listOccurrencesBetween).mockResolvedValue([]);
  jest.mocked(listTasksDue).mockResolvedValue([]);
  jest.mocked(countActiveEvents).mockResolvedValue(0);
  jest.mocked(countActiveRecipients).mockResolvedValue(0);
  jest.mocked(getAnnualBudget).mockResolvedValue({
    amount: 500_000,
    spent: 0,
    budgetAmountX100: '50000000',
    actualSpendX100: '0',
    percent: 0,
    alert: false,
  });

  await render(
    <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
      <HomeScreen />
    </SafeAreaInsetsContext.Provider>,
  );

  expect(await screen.findByText('Bắt đầu nhanh · 1/3')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Thêm sự kiện đầu tiên' })).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Thêm người nhận đầu tiên' }));
  expect(mockPush).toHaveBeenCalledWith('/recipients/new');
});

test('Việc vừa tick được gạch ngang, Hoàn tác mở lại và ghi lại trạng thái chưa xong', async () => {
  const task = {
    id: '11',
    occurrenceId: '5',
    title: 'Mua quà',
    dueOn: todayVn(),
    isDone: false,
    eventTitle: 'Sinh nhật Mẹ',
  };
  jest.mocked(listOccurrencesBetween).mockResolvedValue([
    {
      id: '5',
      eventId: '1',
      title: 'Sinh nhật Mẹ',
      eventType: 'BIRTHDAY',
      date: todayVn(),
      status: 'PLANNED',
      timezone: 'Asia/Ho_Chi_Minh',
      recipientNames: ['Mẹ'],
      primaryRecipientName: 'Mẹ',
      openTaskCount: 1,
      doneTaskCount: 0,
    } as never,
  ]);
  jest.mocked(listTasksDue).mockResolvedValue([task]);
  jest.mocked(countActiveEvents).mockResolvedValue(1);
  jest.mocked(getAnnualBudget).mockResolvedValue(null as never);
  jest.mocked(setTaskDone).mockResolvedValue(undefined);

  await render(
    <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
      <HomeScreen />
    </SafeAreaInsetsContext.Provider>,
  );

  await fireEvent.press(await screen.findByRole('checkbox', { name: 'Mua quà, Sinh nhật Mẹ' }));
  expect(setTaskDone).toHaveBeenLastCalledWith(profile, '11', true);
  await fireEvent.press(await screen.findByRole('button', { name: 'Hoàn tác Mua quà' }));
  expect(setTaskDone).toHaveBeenLastCalledWith(profile, '11', false);
});

test('Thẻ sự kiện gần nhất có Gợi ý quà và Chi tiết mở đúng màn', async () => {
  jest.mocked(listOccurrencesBetween).mockResolvedValue([
    {
      id: '5',
      eventId: '1',
      title: 'Sinh nhật Mẹ',
      eventType: 'BIRTHDAY',
      date: todayVn(),
      status: 'PLANNED',
      timezone: 'Asia/Ho_Chi_Minh',
      recipientNames: ['Mẹ'],
      primaryRecipientName: 'Mẹ',
      openTaskCount: 0,
      doneTaskCount: 0,
    } as never,
  ]);
  jest.mocked(listTasksDue).mockResolvedValue([]);
  jest.mocked(countActiveEvents).mockResolvedValue(1);
  jest.mocked(getAnnualBudget).mockResolvedValue(null as never);
  mockPush.mockClear();

  await render(
    <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
      <HomeScreen />
    </SafeAreaInsetsContext.Provider>,
  );

  await fireEvent.press(await screen.findByRole('button', { name: 'Gợi ý quà' }));
  expect(mockPush).toHaveBeenLastCalledWith('/(app)/(tabs)/discover');
  await fireEvent.press(screen.getByRole('button', { name: 'Chi tiết' }));
  expect(mockPush).toHaveBeenLastCalledWith('/events/1?occurrence=5');
});
