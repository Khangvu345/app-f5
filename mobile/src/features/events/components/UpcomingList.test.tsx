import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { listOccurrencesBetween, listOccurrencesInMonth } from '../api/events.api';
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
  todayVn: () => '2026-12-28',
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

function occurrence(id: string, title: string, date: string): OccurrenceItem {
  return {
    id,
    eventId: '2',
    title,
    eventType: 'CUSTOM',
    date,
    status: 'PLANNED',
    timezone: 'Asia/Ho_Chi_Minh',
    recipientNames: [],
    primaryRecipientName: '',
    openTaskCount: 0,
    doneTaskCount: 0,
  };
}

test('danh sách lấy từ hôm nay qua nhiều năm dù đang xem tháng khác và mở đúng lần diễn ra', async () => {
  jest.mocked(listOccurrencesInMonth).mockResolvedValue([]);
  const items = [
    occurrence('10', 'Hôm nay có tiệc', '2026-12-28'),
    occurrence('11', 'Dịp tháng sau', '2027-01-20'),
    occurrence('12', 'Dịp cuối năm sau', '2027-12-28'),
  ];
  const later = occurrence('13', 'Dịp năm 2028', '2028-12-28');
  jest
    .mocked(listOccurrencesBetween)
    .mockImplementation(async (_profile, _from, to) =>
      to >= '2028-12-31' ? [...items, later] : items,
    );

  await render(
    <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
      <CalendarScreen />
    </SafeAreaInsetsContext.Provider>,
  );
  await fireEvent.press(await screen.findByRole('button', { name: 'Tháng trước' }));
  expect(listOccurrencesInMonth).toHaveBeenLastCalledWith(mockState.profile, 2026, 11);
  await fireEvent.press(screen.getByText('Danh sách'));

  for (const item of items) expect(await screen.findByText(item.title)).toBeOnTheScreen();
  expect(listOccurrencesBetween).toHaveBeenLastCalledWith(
    mockState.profile,
    '2026-12-28',
    '2027-12-31',
  );
  await fireEvent.press(screen.getByText('Dịp cuối năm sau'));
  expect(router.push).toHaveBeenCalledWith('/events/2?occurrence=12');

  await fireEvent.press(screen.getByText('Xem thêm năm 2028'));
  expect(await screen.findByText(later.title)).toBeOnTheScreen();
  expect(screen.getAllByText('Dịp tháng sau')).toHaveLength(1);

  await fireEvent.press(screen.getByText('Tháng'));
  expect(await screen.findByText('Tháng 11 · 2026')).toBeOnTheScreen();
}, 30000);
