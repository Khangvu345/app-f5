import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { listOccurrencesBetween, listOccurrencesInMonth } from '../api/events.api';
import { focusMovedDate } from '../hooks/useCalendar';
import type { OccurrenceItem } from '../types/events.types';

import { CalendarScreen } from './CalendarScreen';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useFocusEffect(effect: () => void | (() => void)) {
    jest.requireActual('react').useEffect(effect, [effect]);
  },
}));
jest.mock('../utils/dates', () => ({
  ...jest.requireActual('../utils/dates'),
  todayVn: () => '2032-12-11',
}));
jest.mock('@/components/ui/Icon', () => ({ Icon: jest.fn() }));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign((select: (state: typeof mockState) => unknown) => select(mockState), {
    getState: () => mockState,
  }),
}));
jest.mock('../api/events.api', () => ({
  listOccurrencesBetween: jest.fn(),
  listOccurrencesInMonth: jest.fn(),
}));
const mockState = { profile: { dbName: 'guest.db', serverUserId: null } };

test('M13: lịch tháng và danh sách giữ ngày đã dời dù truy vấn tháng cũ trả về muộn', async () => {
  const item: OccurrenceItem = {
    id: '1',
    eventId: '2',
    title: 'Dịp đã dời',
    eventType: 'CUSTOM',
    date: '2033-01-01',
    status: 'PLANNED',
    timezone: 'Asia/Ho_Chi_Minh',
    recipientNames: [],
    primaryRecipientName: '',
    openTaskCount: 0,
    doneTaskCount: 0,
  };
  let finish!: (items: OccurrenceItem[]) => void;
  const pending = new Promise<OccurrenceItem[]>((resolve) => {
    finish = resolve;
  });
  jest
    .mocked(listOccurrencesInMonth)
    .mockImplementation(async (_, year, month) =>
      year === 2033 && month === 1 ? [item] : pending,
    );
  jest.mocked(listOccurrencesBetween).mockResolvedValue([item]);
  focusMovedDate(mockState.profile, item.date);
  await render(
    <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
      <CalendarScreen />
    </SafeAreaInsetsContext.Provider>,
  );
  expect(listOccurrencesInMonth).toHaveBeenCalledWith(mockState.profile, 2032, 12);
  expect(await screen.findByText(item.title)).toBeOnTheScreen();
  expect(screen.getByText('Tháng 1 · 2033')).toBeOnTheScreen();
  await act(async () => {
    finish([{ ...item, title: 'Ngày cũ', date: '2032-12-11' }]);
    await pending;
  });
  expect(screen.getByText(item.title)).toBeOnTheScreen();
  expect(screen.queryByText('Ngày cũ')).toBeNull();
  await fireEvent.press(screen.getByText('Danh sách'));
  expect(await screen.findByText(item.title)).toBeOnTheScreen();
  expect(listOccurrencesBetween).toHaveBeenCalledWith(
    mockState.profile,
    '2032-12-11',
    '2033-12-31',
  );
  expect(screen.queryByText('Ngày cũ')).toBeNull();
}, 30000);
