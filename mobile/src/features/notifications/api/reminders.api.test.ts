import { queryAll, queryFirst } from '@/services/storage/local-db';
import {
  getTrialUsage,
  PendingReminderConflictError,
  reconcileReminders,
  scheduleReminder,
} from '@/services/storage/local-storage';
import type { LocalProfile, ReminderScheduler } from '@/types/local-storage';

import { buildReminderContent } from '../utils/reminderTime';

import {
  listReminderRules,
  refreshEventReminders,
  refreshProfileReminderPrivacy,
  saveReminderRules,
  setProfileRemindersEnabled,
} from './reminders.api';

jest.mock('@/services/storage/local-db', () => ({
  newOperationId: (prefix: string) => `${prefix}-test`,
  queryAll: jest.fn(),
  queryFirst: jest.fn(),
  runInTransaction: jest.fn(),
  toLocalId: (value: string) => value,
}));
jest.mock('@/services/storage/local-storage', () => ({
  getTrialUsage: jest.fn(),
  PendingReminderConflictError: class extends Error {},
  readLocalAccountSettings: jest.fn(async () => ({
    notificationPrivacy: true,
    remindersEnabled: true,
  })),
  reconcileReminders: jest.fn(),
  saveLocalAccountSettings: jest.fn(),
  scheduleReminder: jest.fn(),
  withActiveProfile: async (
    _profile: LocalProfile,
    work: (db: { runAsync: () => Promise<void> }) => Promise<unknown>,
  ) => work({ runAsync: async () => undefined }),
}));

const profile: LocalProfile = { dbName: 'giftmate-profile-1.db', serverUserId: null };
const scheduler: ReminderScheduler = {
  ensureScheduled: jest.fn(),
  cancelScheduled: jest.fn(),
};
const now = new Date(2026, 9, 1, 12, 0);

const mockedAll = jest.mocked(queryAll);
const mockedFirst = jest.mocked(queryFirst);
const mockedSchedule = jest.mocked(scheduleReminder);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(reconcileReminders).mockResolvedValue(undefined);
  mockedFirst.mockResolvedValue({ title: 'Sinh nhật Mẹ', timezone: 'Asia/Ho_Chi_Minh' });
});

describe('listReminderRules', () => {
  it('ánh xạ hàng SQLite sang ReminderRule', async () => {
    mockedAll.mockResolvedValue([
      {
        id: '5',
        eventId: '1',
        daysBefore: 7,
        reminderTime: '08:00',
        isEnabled: 1,
        deletedAt: null,
      },
    ]);
    await expect(listReminderRules(profile, '1')).resolves.toEqual([
      { id: '5', eventId: '1', daysBefore: 7, reminderTime: '08:00', isEnabled: true },
    ]);
  });
});

describe('saveReminderRules', () => {
  function setupRows() {
    mockedAll
      .mockResolvedValueOnce([{ id: '9', date: '2026-11-03' }]) // lần diễn ra sắp tới
      .mockResolvedValueOnce([]) // mốc đã có
      .mockResolvedValueOnce([]); // lịch đang hoạt động
  }

  it('tạo mốc mới qua scheduleReminder với INSERT đầu vào reminder_rules và lịch kèm theo', async () => {
    setupRows();
    mockedSchedule.mockResolvedValue('created');
    const result = await saveReminderRules(
      profile,
      '1',
      [{ daysBefore: 7, reminderTime: '08:00', isEnabled: true }],
      { scheduler, now },
    );
    expect(result).toEqual({ outcome: 'saved' });
    const call = mockedSchedule.mock.calls[0][0];
    expect(call.statements[0].sql).toMatch(/^INSERT INTO profile\.reminder_rules/);
    expect(call.statements[0].params).toEqual(['1', 7, '08:00', 1]);
    expect(call.statements[1].sql).toMatch(/INSERT INTO profile\.notification_schedules/);
    expect(call.statements[1].params?.slice(0, 4)).toEqual([
      '9',
      7,
      '1',
      '2026-10-27T01:00:00.000Z',
    ]);
    expect(call.request).toMatchObject({ fireAt: '2026-10-27T01:00:00.000Z', daysBefore: 7 });
  });

  it('một mốc lặp đặt lịch cho mỗi lần diễn ra và chỉ dùng một lần gọi bộ đếm', async () => {
    mockedAll
      .mockResolvedValueOnce([
        { id: '9007199254740995', date: '2026-11-03' },
        { id: '9007199254740996', date: '2027-11-03' },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    mockedSchedule.mockResolvedValue('created');
    jest.mocked(scheduler.ensureScheduled).mockResolvedValue(true);

    const result = await saveReminderRules(
      profile,
      '9007199254740994',
      [{ daysBefore: 7, reminderTime: '08:00', isEnabled: true }],
      { scheduler, now },
    );
    expect(result.outcome).toBe('saved');
    expect(mockedSchedule).toHaveBeenCalledTimes(1);
    expect(mockedSchedule.mock.calls[0][0].statements[1].params?.[0]).toBe('9007199254740995');
    expect(scheduler.ensureScheduled).toHaveBeenCalledWith(
      expect.stringContaining('9007199254740996'),
      expect.objectContaining({ fireAt: '2027-10-27T01:00:00.000Z' }),
    );
  });

  it('dừng tạo thêm và báo hết lượt khi scheduleReminder trả limit-reached', async () => {
    setupRows();
    jest.mocked(getTrialUsage).mockResolvedValue({ recipient: 0, event: 0, reminder: 3, idea: 0 });
    mockedSchedule.mockResolvedValue('limit-reached');
    const result = await saveReminderRules(
      profile,
      '1',
      [
        { daysBefore: 7, reminderTime: '08:00', isEnabled: true },
        { daysBefore: 3, reminderTime: '08:00', isEnabled: true },
      ],
      { scheduler, now },
    );
    expect(result).toEqual({ outcome: 'limit-reached' });
    expect(mockedSchedule).toHaveBeenCalledTimes(1);
    expect(reconcileReminders).not.toHaveBeenCalled();
  });

  it('kiểm tra lịch đang chờ rồi lưu lại khi lượt giữ chỗ đã được giải phóng', async () => {
    setupRows();
    setupRows();
    jest.mocked(getTrialUsage).mockResolvedValue({ recipient: 0, event: 0, reminder: 2, idea: 0 });
    jest.mocked(reconcileReminders).mockRejectedValue(new Error('One schedule is still pending'));
    mockedSchedule.mockResolvedValueOnce('limit-reached').mockResolvedValueOnce('created');

    const result = await saveReminderRules(
      profile,
      '1',
      [{ daysBefore: 0, reminderTime: '08:00', isEnabled: true }],
      { scheduler, now },
    );

    expect(reconcileReminders).toHaveBeenCalledWith(scheduler);
    expect(mockedSchedule).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ outcome: 'saved' });
  });

  it('thử lại giờ mới sau khi đối soát lịch cũ trùng mã thao tác', async () => {
    setupRows();
    setupRows();
    mockedSchedule
      .mockRejectedValueOnce(new PendingReminderConflictError())
      .mockResolvedValueOnce('created');

    const result = await saveReminderRules(
      profile,
      '1',
      [{ daysBefore: 0, reminderTime: '09:00', isEnabled: true }],
      { scheduler, now },
    );

    expect(reconcileReminders).toHaveBeenCalledWith(scheduler);
    expect(mockedSchedule).toHaveBeenCalledTimes(2);
    expect(mockedSchedule.mock.calls[1][0].request).toMatchObject({
      fireAt: '2026-11-03T02:00:00.000Z',
    });
    expect(result).toEqual({ outcome: 'saved' });
  });

  it('báo lịch đang chờ nếu lượt còn lại vẫn bị giữ chỗ', async () => {
    setupRows();
    setupRows();
    jest.mocked(getTrialUsage).mockResolvedValue({ recipient: 0, event: 0, reminder: 2, idea: 0 });
    mockedSchedule.mockResolvedValue('limit-reached');

    const result = await saveReminderRules(
      profile,
      '1',
      [{ daysBefore: 0, reminderTime: '08:00', isEnabled: true }],
      { scheduler, now },
    );

    expect(mockedSchedule).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ outcome: 'schedule-pending' });
  });

  it('báo thiếu quyền khi hệ điều hành từ chối lịch', async () => {
    setupRows();
    mockedSchedule.mockResolvedValue('rejected');
    const result = await saveReminderRules(
      profile,
      '1',
      [{ daysBefore: 7, reminderTime: '08:00', isEnabled: true }],
      { scheduler, now },
    );
    expect(result).toEqual({ outcome: 'permission-denied' });
  });
});

describe('refreshEventReminders', () => {
  it('ném lỗi khi hệ điều hành từ chối quyền đặt lịch nhắc', async () => {
    mockedAll
      .mockResolvedValueOnce([{ id: '9', date: '2026-11-03' }])
      .mockResolvedValueOnce([
        {
          id: '5',
          eventId: '1',
          daysBefore: 7,
          reminderTime: '08:00',
          isEnabled: 1,
          deletedAt: null,
          hasHistory: 0,
        },
      ])
      .mockResolvedValueOnce([]);

    mockedSchedule.mockResolvedValue('rejected');

    await expect(refreshEventReminders(profile, '1', { scheduler, now })).rejects.toThrow(
      'Bạn chưa cấp quyền thông báo',
    );

    expect(mockedSchedule).toHaveBeenCalledTimes(1);
  });
});

describe('setProfileRemindersEnabled', () => {
  it('trả lỗi khi bật thông báo nhưng hệ điều hành từ chối đặt lịch', async () => {
    mockedAll
      .mockResolvedValueOnce([{ id: '1' }])
      .mockResolvedValueOnce([{ id: '9', date: '2026-11-03' }])
      .mockResolvedValueOnce([
        {
          id: '5',
          eventId: '1',
          daysBefore: 7,
          reminderTime: '08:00',
          isEnabled: 1,
          deletedAt: null,
          hasHistory: 0,
        },
      ])
      .mockResolvedValueOnce([]);

    mockedSchedule.mockResolvedValue('rejected');

    await expect(setProfileRemindersEnabled(profile, true, { scheduler, now })).rejects.toThrow(
      'Không thể đồng bộ toàn bộ lịch nhắc',
    );

    expect(reconcileReminders).toHaveBeenCalledWith(scheduler);
    expect(mockedSchedule).toHaveBeenCalledTimes(1);
  });
});

describe('refreshProfileReminderPrivacy', () => {
  it('hủy lịch cũ và đặt lại lịch với nội dung riêng tư mới', async () => {
    mockedAll.mockReset();

    const oldSchedule = {
      occurrenceId: '9',
      daysBefore: 7,
      notificationId: 'old-notification',
      scheduledAt: '2026-10-27T01:00:00.000Z',
      pendingSnoozeId: null,
      status: 'SCHEDULED',
    };

    mockedAll
      .mockResolvedValueOnce([{ id: '1' }])
      .mockResolvedValueOnce([{ id: '9', date: '2026-11-03' }])
      .mockResolvedValueOnce([oldSchedule])
      .mockResolvedValueOnce([oldSchedule]);

    jest.mocked(scheduler.cancelScheduled).mockResolvedValue(true);
    jest.mocked(scheduler.ensureScheduled).mockResolvedValue(true);

    await refreshProfileReminderPrivacy(profile, true, {
      scheduler,
      now,
    });

    expect(scheduler.cancelScheduled).toHaveBeenCalledWith('old-notification');

    expect(scheduler.ensureScheduled).toHaveBeenCalledWith('old-notification', {
      eventId: '1',
      daysBefore: 7,
      fireAt: '2026-10-27T01:00:00.000Z',
      ...buildReminderContent('Sinh nhật Mẹ', 7, true),
    });
  });

  it('báo lỗi nếu không hủy được lịch thông báo cũ', async () => {
    mockedAll.mockReset();

    const oldSchedule = {
      occurrenceId: '9',
      daysBefore: 7,
      notificationId: 'old-notification',
      scheduledAt: '2026-10-27T01:00:00.000Z',
      pendingSnoozeId: null,
      status: 'SCHEDULED',
    };

    mockedAll
      .mockResolvedValueOnce([{ id: '1' }])
      .mockResolvedValueOnce([{ id: '9', date: '2026-11-03' }])
      .mockResolvedValueOnce([oldSchedule])
      .mockResolvedValueOnce([oldSchedule]);

    jest.mocked(scheduler.cancelScheduled).mockResolvedValue(false);

    await expect(
      refreshProfileReminderPrivacy(profile, false, {
        scheduler,
        now,
      }),
    ).rejects.toThrow('Không thể đồng bộ chế độ riêng tư cho toàn bộ lịch nhắc');

    expect(scheduler.cancelScheduled).toHaveBeenCalledWith('old-notification');
    expect(scheduler.ensureScheduled).not.toHaveBeenCalled();
  });
  it('hủy lịch đã hết hạn và không đăng ký lại lịch đó', async () => {
    mockedAll.mockReset();

    const expiredSchedule = {
      occurrenceId: '9',
      daysBefore: 7,
      notificationId: 'expired-notification',
      scheduledAt: '2026-09-30T01:00:00.000Z',
      pendingSnoozeId: null,
      status: 'SCHEDULED' as const,
    };

    mockedAll
      .mockResolvedValueOnce([{ id: '1' }])
      .mockResolvedValueOnce([{ id: '9', date: '2026-11-03' }])
      .mockResolvedValueOnce([expiredSchedule])
      .mockResolvedValueOnce([expiredSchedule]);

    jest.mocked(scheduler.cancelScheduled).mockResolvedValue(true);
    jest.mocked(scheduler.ensureScheduled).mockResolvedValue(true);

    await refreshProfileReminderPrivacy(profile, true, {
      scheduler,
      now,
    });

    expect(scheduler.cancelScheduled).toHaveBeenCalledWith('expired-notification');
    expect(scheduler.ensureScheduled).not.toHaveBeenCalled();
  });
  it('tiếp tục cập nhật lịch tiếp theo khi một lịch không thể hủy', async () => {
    mockedAll.mockReset();

    const schedules = [
      {
        occurrenceId: '9',
        daysBefore: 7,
        notificationId: 'failed-notification',
        scheduledAt: '2026-10-27T01:00:00.000Z',
        pendingSnoozeId: null,
        status: 'SCHEDULED' as const,
      },
      {
        occurrenceId: '10',
        daysBefore: 3,
        notificationId: 'next-notification',
        scheduledAt: '2026-10-31T01:00:00.000Z',
        pendingSnoozeId: null,
        status: 'SCHEDULED' as const,
      },
    ];

    mockedAll
      .mockResolvedValueOnce([{ id: '1' }])
      .mockResolvedValueOnce([
        { id: '9', date: '2026-11-03' },
        { id: '10', date: '2026-11-03' },
      ])
      .mockResolvedValueOnce(schedules)
      .mockResolvedValueOnce(schedules);

    jest.mocked(scheduler.cancelScheduled).mockImplementation(async (id) => {
      return id !== 'failed-notification';
    });

    jest.mocked(scheduler.ensureScheduled).mockResolvedValue(true);

    await expect(
      refreshProfileReminderPrivacy(profile, true, {
        scheduler,
        now,
      }),
    ).rejects.toThrow('Không thể đồng bộ chế độ riêng tư');

    expect(scheduler.cancelScheduled).toHaveBeenCalledWith('failed-notification');
    expect(scheduler.cancelScheduled).toHaveBeenCalledWith('next-notification');

    expect(scheduler.ensureScheduled).toHaveBeenCalledWith(
      'next-notification',
      expect.objectContaining({
        eventId: '1',
        daysBefore: 3,
        fireAt: '2026-10-31T01:00:00.000Z',
      }),
    );
  });
});
