import { act, renderHook, waitFor } from '@testing-library/react-native';

import {
  getNextReminderDays,
  getReminderEventInfo,
  getReminderTrialRemaining,
  listKnownReminderDays,
  listReminderRules,
  saveReminderRules,
} from '../api/reminders.api';

import { useReminderSettings } from './useReminderSettings';

jest.mock('@/store/auth.store', () => {
  const state = { profile: { dbName: 'guest.db', serverUserId: null } };
  return { useAuthStore: (select: (value: typeof state) => unknown) => select(state) };
});
jest.mock('../store/notification-prefs.store', () => {
  const state = { isPrivate: true, load: jest.fn() };
  return {
    useNotificationPrefsStore: Object.assign(
      (select: (value: typeof state) => unknown) => select(state),
      { getState: () => state },
    ),
  };
});
jest.mock('../api/notification.permission', () => ({ getNotificationPermission: jest.fn() }));
jest.mock('../api/reminders.api', () => ({
  getNextReminderDays: jest.fn(),
  getReminderEventInfo: jest.fn(),
  getReminderTrialRemaining: jest.fn(),
  listKnownReminderDays: jest.fn(),
  listReminderRules: jest.fn(),
  saveReminderRules: jest.fn(),
  snoozeNextReminder: jest.fn(),
}));

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(getReminderEventInfo).mockResolvedValue({
    eventId: '1',
    title: 'Sinh nhật Linh',
    timezone: 'Asia/Ho_Chi_Minh',
    upcoming: [],
  });
  jest.mocked(getNextReminderDays).mockResolvedValue(null);
  jest.mocked(listKnownReminderDays).mockResolvedValue([]);
  jest.mocked(listReminderRules).mockResolvedValue([]);
  jest.mocked(saveReminderRules).mockResolvedValue({ outcome: 'saved' });
});

test('chọn hết lượt còn lại trên form vẫn có thể lưu và chưa báo đã dùng hết', async () => {
  jest.mocked(getReminderTrialRemaining).mockResolvedValue(1);
  const { result } = await renderHook(() => useReminderSettings('1'));
  await waitFor(() => expect(result.current.status).toBe('ready'));

  expect(result.current.days).toEqual([0]);
  expect(result.current.isTrialExhausted).toBe(false);
  expect(result.current.notice).toBeNull();

  await act(async () => result.current.toggleDay(7));
  expect(result.current.notice).toBe('selection-limit');
  expect(result.current.days).toEqual([0]);

  await act(async () => result.current.toggleDay(0));
  await act(async () => result.current.toggleDay(7));
  expect(result.current.notice).toBeNull();
  await act(async () => {
    expect(await result.current.save()).toBe(true);
  });
  expect(saveReminderRules).toHaveBeenCalledWith(
    { dbName: 'guest.db', serverUserId: null },
    '1',
    [{ daysBefore: 7, reminderTime: '08:00', isEnabled: true }],
    { isPrivate: true },
  );
});

test('hết lượt vẫn lưu được khi đổi giờ của một mốc đã đặt', async () => {
  jest.mocked(getReminderTrialRemaining).mockResolvedValue(0);
  jest.mocked(listKnownReminderDays).mockResolvedValue([0]);
  jest
    .mocked(listReminderRules)
    .mockResolvedValue([
      { id: '8', eventId: '1', daysBefore: 0, reminderTime: '08:00', isEnabled: true },
    ]);

  const { result } = await renderHook(() => useReminderSettings('1'));
  await waitFor(() => expect(result.current.status).toBe('ready'));
  expect(result.current.isTrialExhausted).toBe(true);
  await act(async () => result.current.toggleDay(7));
  expect(result.current.notice).toBe('limit-reached');
  expect(result.current.days).toEqual([0]);
  await act(async () => result.current.setTime('09:15'));
  await act(async () => {
    expect(await result.current.save()).toBe(true);
  });
  expect(saveReminderRules).toHaveBeenCalledWith(
    { dbName: 'guest.db', serverUserId: null },
    '1',
    [{ daysBefore: 0, reminderTime: '09:15', isEnabled: true }],
    { isPrivate: true },
  );
});
