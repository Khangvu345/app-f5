import { act, renderHook, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { createEvent, getEvent, updateEvent } from '../api/events.api';
import { todayVn } from '../utils/dates';

import { useEventForm } from './useEventForm';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn() },
  useFocusEffect(effect: () => void | (() => void)) {
    jest.requireActual('react').useEffect(effect, [effect]);
  },
}));
jest.mock('@/services/storage/local-db', () => ({ newOperationId: () => 'operation' }));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign((select: (state: typeof mockState) => unknown) => select(mockState), {
    getState: () => mockState,
  }),
}));
jest.mock('../../recipients/api/recipients.api', () => ({
  listRecipientSummaries: async () => [{ id: '1', name: 'Linh' }],
}));
jest.mock('../api/events.api', () => ({
  createEvent: jest.fn(),
  deleteEvent: jest.fn(),
  getEvent: jest.fn(),
  updateEvent: jest.fn(),
}));
const mockState = { profile: { dbName: 'guest.db', serverUserId: null } };

test('tạo sự kiện một lần đã qua báo lỗi tại trường ngày và không gọi lưu', async () => {
  const { result } = await renderHook(() =>
    useEventForm({ eventId: null, initialRecipientId: '1' }),
  );
  await waitFor(() => expect(result.current.fields.recipientIds).toEqual(['1']));
  await act(async () => {
    result.current.setField('title', 'Tiệc');
    result.current.setField('isRecurring', false);
    result.current.setField('day', '1');
    result.current.setField('month', '1');
    result.current.setField('year', '2020');
  });
  await act(() => result.current.submit());
  expect(result.current.errors.date).toMatch(/đã qua/);
  expect(createEvent).not.toHaveBeenCalled();

  const [year, month, day] = todayVn().split('-');
  jest.mocked(createEvent).mockResolvedValue({ status: 'created', eventId: '5' });
  await act(async () => {
    result.current.setField('day', day);
    result.current.setField('month', month);
    result.current.setField('year', year);
  });
  await act(() => result.current.submit());
  expect(createEvent).toHaveBeenCalledTimes(1);
  expect(result.current.submitError).toBeNull();
  expect(router.replace).toHaveBeenCalledWith('/events/5');
}, 30000);

test('sự kiện một lần đã qua trong lịch sử vẫn sửa được, kể cả đổi sang ngày đã qua khác', async () => {
  jest.mocked(getEvent).mockResolvedValue({
    id: '9',
    title: 'Tiệc cũ',
    eventType: 'CUSTOM',
    calendarType: 'SOLAR',
    day: 1,
    month: 1,
    year: 2020,
    isLeapMonth: false,
    isRecurring: false,
    leapDayPolicy: null,
    endDate: null,
    defaultBudget: null,
    notes: '',
    timezone: 'Asia/Ho_Chi_Minh',
    recipients: [{ id: '1', name: 'Linh', isPrimary: true }],
  });
  jest.mocked(updateEvent).mockResolvedValue({ moved: new Map(), isReminderSynced: true });
  const { result } = await renderHook(() => useEventForm({ eventId: '9' }));
  await waitFor(() => expect(result.current.fields.title).toBe('Tiệc cũ'));
  await act(() => result.current.submit());
  expect(result.current.errors).toEqual({});
  expect(result.current.submitError).toBeNull();
  expect(updateEvent).toHaveBeenCalledTimes(1);
  expect(router.back).toHaveBeenCalledTimes(1);

  await act(async () => result.current.setField('day', '2'));
  await act(() => result.current.submit());
  expect(result.current.errors).toEqual({});
  expect(result.current.submitError).toBeNull();
  expect(updateEvent).toHaveBeenLastCalledWith(
    mockState.profile,
    '9',
    expect.objectContaining({ day: 2, month: 1, year: 2020 }),
  );
  expect(router.back).toHaveBeenCalledTimes(2);
}, 30000);
