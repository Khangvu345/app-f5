import { isRunningInExpoGo } from 'expo';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import {
  notificationScheduler,
  parseReminderRequest,
  REMINDER_CHANNEL_ID,
} from './notification.scheduler';

jest.mock('expo', () => ({ isRunningInExpoGo: jest.fn() }));
jest.mock('expo-notifications', () => ({
  getAllScheduledNotificationsAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));

const mocked = jest.mocked(Notifications);

function request(fireAt: string | null) {
  return { eventId: '1', daysBefore: 7, title: 'Còn 7 ngày', body: 'Nội dung', fireAt };
}

function futureFireAt(): string {
  const date = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T08:00`;
}

beforeEach(() => {
  jest.resetAllMocks();
  mocked.getAllScheduledNotificationsAsync.mockResolvedValue([]);
  mocked.getPermissionsAsync.mockResolvedValue({ granted: true } as never);
  mocked.scheduleNotificationAsync.mockResolvedValue('op-1');
  mocked.cancelScheduledNotificationAsync.mockResolvedValue(undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('parseReminderRequest', () => {
  it('nhận dữ liệu đúng dạng và từ chối dữ liệu sai', () => {
    expect(parseReminderRequest(request(null))).toEqual(request(null));
    expect(parseReminderRequest({ eventId: 1 })).toBeNull();
    expect(parseReminderRequest('x')).toBeNull();
  });
});

describe('ensureScheduled', () => {
  it('dùng kênh mặc định trên Android Expo Go', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(isRunningInExpoGo).mockReturnValue(true);

    await expect(
      notificationScheduler.ensureScheduled('op-1', request(futureFireAt())),
    ).resolves.toBe(true);
    expect(mocked.setNotificationChannelAsync).not.toHaveBeenCalled();
    expect(mocked.scheduleNotificationAsync.mock.calls[0][0].trigger).toMatchObject({
      type: 'date',
      channelId: undefined,
    });
  });

  it('dùng kênh nhắc riêng trong bản Android cài riêng', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(isRunningInExpoGo).mockReturnValue(false);

    await expect(
      notificationScheduler.ensureScheduled('op-1', request(futureFireAt())),
    ).resolves.toBe(true);
    expect(mocked.setNotificationChannelAsync).toHaveBeenCalledWith(REMINDER_CHANNEL_ID, {
      name: 'Nhắc nhở',
      importance: AndroidImportance.DEFAULT,
    });
    expect(mocked.scheduleNotificationAsync.mock.calls[0][0].trigger).toMatchObject({
      type: 'date',
      channelId: REMINDER_CHANNEL_ID,
    });
  });

  it('đặt lịch với identifier = operationId', async () => {
    await expect(
      notificationScheduler.ensureScheduled('op-1', request(futureFireAt())),
    ).resolves.toBe(true);
    expect(mocked.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    expect(mocked.scheduleNotificationAsync.mock.calls[0][0].identifier).toBe('op-1');
  });

  it('idempotent: đã có lịch cùng identifier thì không tạo lại', async () => {
    mocked.getAllScheduledNotificationsAsync.mockResolvedValue([{ identifier: 'op-1' } as never]);
    await expect(
      notificationScheduler.ensureScheduled('op-1', request(futureFireAt())),
    ).resolves.toBe(true);
    expect(mocked.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('chưa cấp quyền thì từ chối chắc chắn', async () => {
    mocked.getPermissionsAsync.mockResolvedValue({ granted: false } as never);
    await expect(
      notificationScheduler.ensureScheduled('op-1', request(futureFireAt())),
    ).resolves.toBe(false);
    expect(mocked.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('không xác nhận lịch nếu giờ nhắc trống hoặc đã qua', async () => {
    await expect(notificationScheduler.ensureScheduled('op-1', request(null))).resolves.toBe(false);
    await expect(
      notificationScheduler.ensureScheduled('op-2', request('2020-01-01T08:00')),
    ).resolves.toBe(false);
    expect(mocked.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('request sai dạng bị từ chối, lỗi hệ điều hành được ném ra', async () => {
    await expect(notificationScheduler.ensureScheduled('op-1', { a: 1 })).resolves.toBe(false);
    mocked.scheduleNotificationAsync.mockRejectedValue(new Error('os'));
    await expect(
      notificationScheduler.ensureScheduled('op-1', request(futureFireAt())),
    ).rejects.toThrow('os');
  });
});

describe('restoreScheduled', () => {
  it('đăng ký lại cùng mã trên Android dù Expo vẫn lưu mã lịch', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mocked.getAllScheduledNotificationsAsync.mockResolvedValue([{ identifier: 'op-1' } as never]);

    await notificationScheduler.restoreScheduled?.('op-1', request(futureFireAt()));

    expect(mocked.getAllScheduledNotificationsAsync).not.toHaveBeenCalled();
    expect(mocked.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    expect(mocked.scheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: 'op-1',
        trigger: expect.objectContaining({ type: 'date' }),
      }),
    );
  });

  it('bỏ qua lịch đã qua và không đặt khi Android chưa cấp quyền', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mocked.getPermissionsAsync.mockResolvedValue({ granted: false } as never);

    await notificationScheduler.restoreScheduled?.('op-1', request('2020-01-01T08:00'));
    await notificationScheduler.restoreScheduled?.('op-1', request(futureFireAt()));

    expect(mocked.getPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(mocked.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});

describe('cancelScheduled', () => {
  it('true khi lịch đã vắng mặt', async () => {
    await expect(notificationScheduler.cancelScheduled('op-1')).resolves.toBe(true);
    expect(mocked.cancelScheduledNotificationAsync).toHaveBeenCalledWith('op-1');
  });

  it('false khi vẫn còn lịch hoặc hủy lỗi', async () => {
    mocked.getAllScheduledNotificationsAsync.mockResolvedValue([{ identifier: 'op-1' } as never]);
    await expect(notificationScheduler.cancelScheduled('op-1')).resolves.toBe(false);
    mocked.cancelScheduledNotificationAsync.mockRejectedValue(new Error('os'));
    await expect(notificationScheduler.cancelScheduled('op-1')).resolves.toBe(false);
  });

  it('true khi lần hủy báo lỗi nhưng lịch đã vắng mặt', async () => {
    mocked.cancelScheduledNotificationAsync.mockRejectedValue(new Error('os'));
    await expect(notificationScheduler.cancelScheduled('op-1')).resolves.toBe(true);
  });
});

test('tìm lịch của đúng file hồ sơ kể cả lịch hoãn chưa lưu', async () => {
  const own = [
    'reminder-giftmate-profile-1.db-50-7',
    'giftmate-giftmate-profile-1.db-50-8-7-2026-12-20T00:00:00.000Z',
    'snooze-2026-12-20T00:00:00.000Z-giftmate-profile-2.db-a-b',
  ];
  const other = [
    'reminder-giftmate-profile-10.db-50-7',
    'snooze-2026-12-20T00:00:00.000Z-giftmate-profile-20.db-a-b',
    'irrelevant-giftmate-profile-2.db-1',
  ];
  mocked.getAllScheduledNotificationsAsync.mockResolvedValue(
    [...own, ...other].map((identifier) => ({ identifier }) as never),
  );
  await expect(
    notificationScheduler.listProfileSchedules?.([
      'giftmate-profile-1.db',
      'giftmate-profile-2.db',
    ]),
  ).resolves.toEqual(own);
});
