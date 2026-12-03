import {
  newOperationId,
  queryAll,
  queryFirst,
  runInTransaction,
  toLocalId,
} from '@/services/storage/local-db';
import {
  getTrialUsage,
  PendingReminderConflictError,
  readLocalAccountSettings,
  reconcileReminders,
  scheduleReminder,
  withActiveProfile,
} from '@/services/storage/local-storage';
import type { LocalProfile, ReminderScheduler } from '@/types/local-storage';

import type {
  ReminderDays,
  ReminderEventInfo,
  ReminderRequest,
  ReminderRule,
  ReminderRuleInput,
  SaveRemindersResult,
  SnoozeOption,
  SnoozeResult,
  UpcomingOccurrence,
} from '../types/notifications.types';
import {
  buildReminderContent,
  computeReminderDate,
  computeSnoozeDate,
  toDateKey,
} from '../utils/reminderTime';

import { notificationScheduler } from './notification.scheduler';

/** Hạn mức mốc nhắc của khách; phải khớp `LIMITS.reminder` trong `local-storage.ts`. */
export const TRIAL_REMINDER_LIMIT = 3;

export interface ReminderApiOptions {
  isPrivate?: boolean;
  scheduler?: ReminderScheduler;
  now?: Date;
}

interface RuleRow {
  id: string;
  eventId: string;
  daysBefore: ReminderDays;
  reminderTime: string;
  isEnabled: number;
  deletedAt: string | null;
  hasHistory: number;
}

interface ScheduleRow {
  occurrenceId: string;
  daysBefore: ReminderDays;
  notificationId: string | null;
  scheduledAt: string;
  status: 'PENDING' | 'SCHEDULED' | 'CANCEL_PENDING';
}

const RULE_SELECT = `SELECT CAST(local_id AS TEXT) AS id, CAST(event_id AS TEXT) AS eventId,
    days_before AS daysBefore, reminder_time AS reminderTime, enabled AS isEnabled,
    deleted_at AS deletedAt,
    EXISTS(SELECT 1 FROM notification_schedules s
      WHERE s.event_id = r.event_id AND s.days_before = r.days_before) AS hasHistory
  FROM reminder_rules r WHERE r.event_id = ?`;

const ACTIVE_SCHEDULE_SELECT = `SELECT CAST(occurrence_id AS TEXT) AS occurrenceId,
    days_before AS daysBefore, local_notification_id AS notificationId, scheduled_at AS scheduledAt, status
  FROM notification_schedules
  WHERE event_id = ? AND status IN ('SCHEDULED', 'PENDING', 'CANCEL_PENDING')`;

function toRule(row: RuleRow): ReminderRule {
  return {
    id: row.id,
    eventId: row.eventId,
    daysBefore: row.daysBefore,
    reminderTime: row.reminderTime,
    isEnabled: row.isEnabled === 1,
  };
}

export async function listReminderRules(
  profile: LocalProfile,
  eventId: string,
): Promise<ReminderRule[]> {
  const rows = await queryAll<RuleRow>(
    profile,
    `${RULE_SELECT} AND deleted_at IS NULL ORDER BY days_before DESC`,
    [toLocalId(eventId)],
  );
  return rows.map(toRule);
}

/** Các mốc từng được tạo cho dịp (kể cả đã xóa mềm): chọn lại những mốc này không tốn lượt dùng thử. */
export async function listKnownReminderDays(
  profile: LocalProfile,
  eventId: string,
): Promise<ReminderDays[]> {
  const rows = await queryAll<RuleRow>(profile, RULE_SELECT, [toLocalId(eventId)]);
  return rows.filter((row) => row.hasHistory).map((row) => row.daysBefore);
}

/** Tiêu đề dịp và các lần diễn ra sắp tới (null nếu dịp đã bị xóa hoặc không tồn tại). */
export async function getReminderEventInfo(
  profile: LocalProfile,
  eventId: string,
  now: Date = new Date(),
): Promise<ReminderEventInfo | null> {
  const event = await queryFirst<{ title: string; timezone: string }>(
    profile,
    'SELECT title, timezone FROM events WHERE local_id = ? AND deleted_at IS NULL',
    [toLocalId(eventId)],
  );
  if (!event) return null;
  const upcoming = await queryAll<UpcomingOccurrence>(
    profile,
    `SELECT CAST(local_id AS TEXT) AS id, local_date AS date FROM event_occurrences
     WHERE event_id = ? AND deleted_at IS NULL AND status IN ('PLANNED', 'PREPARING', 'ACTIVE')
       AND local_date >= ? ORDER BY local_date`,
    [toLocalId(eventId), toDateKey(now, event.timezone)],
  );
  return { eventId, title: event.title, timezone: event.timezone, upcoming };
}

/** Số mốc nhắc mới khách còn tạo được; null nghĩa là không giới hạn (hồ sơ tài khoản). */
export async function getReminderTrialRemaining(profile: LocalProfile): Promise<number | null> {
  if (profile.serverUserId !== null) return null;
  const usage = await getTrialUsage();
  return Math.max(0, TRIAL_REMINDER_LIMIT - usage.reminder);
}

interface SaveContext {
  profile: LocalProfile;
  eventId: string;
  scheduler: ReminderScheduler;
  isPrivate: boolean;
  now: Date;
}

interface DesiredSchedule {
  occurrenceId: string;
  fireAt: string;
}

function buildRequest(
  context: SaveContext,
  info: ReminderEventInfo,
  daysBefore: number,
  fireAt: string,
): ReminderRequest {
  return {
    eventId: info.eventId,
    daysBefore,
    fireAt,
    ...buildReminderContent(info.title, daysBefore, context.isPrivate),
  };
}

const upsertRuleSql = (table: string): string => `INSERT INTO ${table}
  (event_id, days_before, reminder_time, enabled)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(event_id, days_before) DO UPDATE SET
    reminder_time = excluded.reminder_time, enabled = excluded.enabled, deleted_at = NULL`;

const upsertScheduleSql = (table: string): string => `INSERT INTO ${table}
  (occurrence_id, days_before, event_id, scheduled_at, local_notification_id, status)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(occurrence_id, days_before) DO UPDATE SET
    scheduled_at = excluded.scheduled_at, local_notification_id = excluded.local_notification_id,
    status = excluded.status`;

function ruleParams(context: SaveContext, input: ReminderRuleInput) {
  return [context.eventId, input.daysBefore, input.reminderTime, input.isEnabled ? 1 : 0];
}

function scheduleParams(
  context: SaveContext,
  input: ReminderRuleInput,
  slot: DesiredSchedule,
  identifier: string,
) {
  return [slot.occurrenceId, input.daysBefore, context.eventId, slot.fireAt, identifier];
}

function desiredSchedules(
  info: ReminderEventInfo,
  input: ReminderRuleInput,
  now: Date,
): DesiredSchedule[] {
  if (!input.isEnabled) return [];
  return info.upcoming.flatMap((occurrence) => {
    const fireAt = computeReminderDate(
      occurrence.date,
      input.daysBefore,
      input.reminderTime,
      info.timezone,
    );
    return fireAt && fireAt > now
      ? [{ occurrenceId: occurrence.id, fireAt: fireAt.toISOString() }]
      : [];
  });
}

async function makeContext(
  profile: LocalProfile,
  eventId: string,
  options: ReminderApiOptions,
): Promise<SaveContext> {
  return {
    profile,
    eventId: toLocalId(eventId),
    scheduler: options.scheduler ?? notificationScheduler,
    isPrivate: options.isPrivate ?? (await readLocalAccountSettings(profile)).notificationPrivacy,
    now: options.now ?? new Date(),
  };
}

async function saveConfiguration(context: SaveContext, input: ReminderRuleInput) {
  await runInTransaction(context.profile, async (db) => {
    await db.runAsync(upsertRuleSql('reminder_rules'), ...ruleParams(context, input));
  });
}

async function cancelSchedule(context: SaveContext, row: ScheduleRow): Promise<boolean> {
  const update = async (isCancelled: boolean) => {
    await runInTransaction(context.profile, async (db) => {
      await db.runAsync(
        `UPDATE notification_schedules SET status = ?,
          local_notification_id = CASE WHEN ? THEN NULL ELSE local_notification_id END
         WHERE event_id = ? AND occurrence_id = ? AND days_before = ?
           AND local_notification_id IS ?`,
        isCancelled ? 'CANCELLED' : 'CANCEL_PENDING',
        isCancelled ? 1 : 0,
        context.eventId,
        row.occurrenceId,
        row.daysBefore,
        row.notificationId,
      );
    });
  };
  if (!row.notificationId) {
    await update(true);
    return true;
  }
  // Ghi ý định trước khi gọi hệ điều hành để lúc mở lại vẫn hủy đúng mã.
  await update(false);
  const isCancelled = await context.scheduler.cancelScheduled(row.notificationId);
  if (isCancelled) await update(true);
  return isCancelled;
}

function sameSchedule(row: ScheduleRow, slot: DesiredSchedule): boolean {
  return (
    row.occurrenceId === slot.occurrenceId &&
    row.status !== 'CANCEL_PENDING' &&
    (row.scheduledAt === slot.fireAt || !!row.notificationId?.startsWith(`snooze-${slot.fireAt}-`))
  );
}

async function scheduleAdditional(
  context: SaveContext,
  info: ReminderEventInfo,
  input: ReminderRuleInput,
  slot: DesiredSchedule,
  existing: ScheduleRow | undefined,
): Promise<boolean> {
  const identifier =
    existing?.notificationId ??
    `giftmate-${context.profile.dbName}-${context.eventId}-${slot.occurrenceId}-${input.daysBefore}-${slot.fireAt}`;
  if (!existing?.notificationId) {
    await runInTransaction(context.profile, async (db) => {
      await db.runAsync(
        upsertScheduleSql('notification_schedules'),
        ...scheduleParams(context, input, slot, identifier),
        'PENDING',
      );
    });
  }
  return withActiveProfile(context.profile, async (db) => {
    const isAccepted = await context.scheduler.ensureScheduled(
      identifier,
      buildRequest(context, info, input.daysBefore, slot.fireAt),
    );
    await db.runAsync(
      `UPDATE profile.notification_schedules SET status = ?,
        local_notification_id = CASE WHEN ? THEN local_notification_id ELSE NULL END
        WHERE event_id = ? AND occurrence_id = ? AND days_before = ? AND local_notification_id = ?`,
      isAccepted ? 'SCHEDULED' : 'FAILED',
      isAccepted ? 1 : 0,
      context.eventId,
      slot.occurrenceId,
      input.daysBefore,
      identifier,
    );
    return isAccepted;
  });
}

async function confirmFirstSchedule(
  context: SaveContext,
  info: ReminderEventInfo,
  input: ReminderRuleInput,
  first: DesiredSchedule,
  existingRuleId?: string,
) {
  const operationId = `reminder-${context.profile.dbName}-${context.eventId}-${input.daysBefore}`;
  return scheduleReminder(
    {
      profile: context.profile,
      operationId,
      existingRuleId,
      statements: [
        { sql: upsertRuleSql('profile.reminder_rules'), params: ruleParams(context, input) },
        {
          sql: upsertScheduleSql('profile.notification_schedules'),
          params: [...scheduleParams(context, input, first, operationId), 'SCHEDULED'],
        },
      ],
      request: buildRequest(context, info, input.daysBefore, first.fireAt),
    },
    context.scheduler,
  );
}

const pending = new Map<string, Promise<unknown>>();

function serializeReminders<T>(context: SaveContext, work: () => Promise<T>): Promise<T> {
  const key = `${context.profile.dbName}:${context.eventId}`;
  const previous = pending.get(key) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(work);
  pending.set(key, current);
  return current.finally(() => {
    if (pending.get(key) === current) pending.delete(key);
  });
}

async function applyReminderRules(
  context: SaveContext,
  desired: readonly ReminderRuleInput[] | null,
): Promise<SaveRemindersResult> {
  const info = await getReminderEventInfo(context.profile, context.eventId, context.now);
  const existing = await queryAll<RuleRow>(context.profile, RULE_SELECT, [context.eventId]);
  const schedules = await queryAll<ScheduleRow>(context.profile, ACTIVE_SCHEDULE_SELECT, [
    context.eventId,
  ]);
  const byDays = new Map(existing.map((row) => [row.daysBefore, row]));
  const rules = new Map(
    (!info ? [] : (desired ?? existing.filter((row) => !row.deletedAt).map(toRule))).map((rule) => [
      rule.daysBefore,
      rule,
    ]),
  );

  if (!info && desired) throw new Error('Không tìm thấy sự kiện');
  for (const row of existing) {
    if (!row.deletedAt && !rules.has(row.daysBefore)) {
      await runInTransaction(context.profile, async (db) => {
        await db.runAsync(
          "UPDATE reminder_rules SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE local_id = ?",
          row.id,
        );
      });
    }
  }

  const slotsByDay = new Map(
    [...rules.values()].map((input) => [
      input.daysBefore,
      info ? desiredSchedules(info, input, context.now) : [],
    ]),
  );
  const blocked = new Set<ReminderDays>();
  const retained: ScheduleRow[] = [];
  for (const row of schedules) {
    if (slotsByDay.get(row.daysBefore)?.some((slot) => sameSchedule(row, slot))) {
      retained.push(row);
    } else if (!(await cancelSchedule(context, row))) {
      blocked.add(row.daysBefore);
    }
  }

  let isDenied = false;
  let isLimited = false;
  for (const input of rules.values()) {
    if (!info) break;
    const known = byDays.get(input.daysBefore);
    const slots = slotsByDay.get(input.daysBefore) ?? [];
    if (!slots.length || known?.hasHistory) {
      // Lưu cấu hình kể cả khi chưa có lịch phù hợp; chưa tính lượt ở bước này.
      if (
        !known ||
        known.deletedAt ||
        known.reminderTime !== input.reminderTime ||
        (known.isEnabled === 1) !== input.isEnabled
      ) {
        await saveConfiguration(context, input);
      }
    }
    if (!slots.length || blocked.has(input.daysBefore)) continue;
    let firstConfirmedId: string | undefined;
    if (!known?.hasHistory) {
      if (isLimited) continue;
      const result = await confirmFirstSchedule(context, info, input, slots[0], known?.id);
      if (result === 'limit-reached') {
        isLimited = true;
        continue;
      }
      if (result === 'rejected') {
        await saveConfiguration(context, input);
        isDenied = true;
        continue;
      }
      firstConfirmedId = slots[0].occurrenceId;
    }
    for (const slot of slots) {
      if (slot.occurrenceId === firstConfirmedId) continue;
      const previous = retained.find(
        (row) => row.daysBefore === input.daysBefore && sameSchedule(row, slot),
      );
      if (previous?.status === 'SCHEDULED') continue;
      if (!(await scheduleAdditional(context, info, input, slot, previous))) isDenied = true;
    }
  }

  if (blocked.size) throw new Error('Chưa hủy được lịch nhắc cũ, vui lòng thử lại');
  if (isLimited) return { outcome: 'limit-reached' };
  return { outcome: isDenied ? 'permission-denied' : 'saved' };
}

export async function saveReminderRules(
  profile: LocalProfile,
  eventId: string,
  rules: readonly ReminderRuleInput[],
  options: ReminderApiOptions = {},
): Promise<SaveRemindersResult> {
  const context = await makeContext(profile, eventId, options);
  return serializeReminders(context, async () => {
    const apply = () =>
      applyReminderRules(context, rules).catch((error: unknown) => {
        if (error instanceof PendingReminderConflictError) {
          return { outcome: 'schedule-pending' } as const;
        }
        throw error;
      });
    const result = await apply();
    if (result.outcome === 'limit-reached' && (await getReminderTrialRemaining(profile)) === 0) {
      return result;
    }
    if (result.outcome !== 'limit-reached' && result.outcome !== 'schedule-pending') return result;

    // SQLite reserves a slot during scheduling. Only OS-confirmed reminders count as used.
    await reconcileReminders(context.scheduler).catch(() => undefined);
    const retried = await apply();
    if (retried.outcome === 'limit-reached' && (await getReminderTrialRemaining(profile)) !== 0) {
      return { outcome: 'schedule-pending' };
    }
    return retried;
  });
}

/** Gọi sau khi thay đổi dịp; dùng các mốc đã lưu và hủy cả lịch của dịp đã xóa. */
export async function refreshEventReminders(
  profile: LocalProfile,
  eventId: string,
  options: ReminderApiOptions = {},
): Promise<void> {
  const context = await makeContext(profile, eventId, options);
  await serializeReminders(context, () => applyReminderRules(context, null));
}

/** Khôi phục lịch còn chờ cả khi app bị ngắt ngay sau giao dịch sửa/xóa sự kiện. */
export async function refreshProfileReminders(profile: LocalProfile): Promise<void> {
  const events = await queryAll<{ id: string }>(
    profile,
    `
    SELECT CAST(event_id AS TEXT) AS id FROM reminder_rules WHERE deleted_at IS NULL
    UNION
    SELECT CAST(event_id AS TEXT) AS id FROM notification_schedules
      WHERE status IN ('PENDING', 'SCHEDULED', 'CANCEL_PENDING')`,
  );
  for (const { id } of events) {
    await refreshEventReminders(profile, id).catch(() => undefined);
  }
}

/** Mốc (số ngày trước) của lần nhắc kế tiếp đang có lịch, hoặc null. */
export async function getNextReminderDays(
  profile: LocalProfile,
  eventId: string,
  now: Date = new Date(),
): Promise<number | null> {
  const row = await queryFirst<{ daysBefore: number }>(
    profile,
    `SELECT days_before AS daysBefore FROM notification_schedules
     WHERE event_id = ? AND status = 'SCHEDULED' AND julianday(scheduled_at) > julianday(?)
     ORDER BY scheduled_at LIMIT 1`,
    [toLocalId(eventId), now.toISOString()],
  );
  return row ? row.daysBefore : null;
}

/** Hoãn lần nhắc kế tiếp: đặt lịch mới trước, chỉ hủy lịch cũ khi lịch mới đã được nhận. */
export async function snoozeNextReminder(
  profile: LocalProfile,
  eventId: string,
  option: SnoozeOption,
  options: ReminderApiOptions = {},
): Promise<SnoozeResult> {
  const now = options.now ?? new Date();
  const scheduler = options.scheduler ?? notificationScheduler;
  const next = await queryFirst<ScheduleRow & { reminderTime: string }>(
    profile,
    `SELECT CAST(s.occurrence_id AS TEXT) AS occurrenceId, s.days_before AS daysBefore,
        s.local_notification_id AS notificationId, s.scheduled_at AS scheduledAt,
        r.reminder_time AS reminderTime
     FROM notification_schedules s
     JOIN reminder_rules r ON r.event_id = s.event_id AND r.days_before = s.days_before
     WHERE s.event_id = ? AND s.status = 'SCHEDULED' AND julianday(s.scheduled_at) > julianday(?) AND r.deleted_at IS NULL
     ORDER BY s.scheduled_at LIMIT 1`,
    [toLocalId(eventId), now.toISOString()],
  );
  if (!next || !next.notificationId) return 'nothing-to-snooze';
  const info = await getReminderEventInfo(profile, eventId, now);
  const snoozeAt = computeSnoozeDate(option, now, next.reminderTime);
  if (!info || !snoozeAt) return 'unavailable';

  const context = await makeContext(profile, eventId, { ...options, now });
  const occurrence = info.upcoming.find((item) => item.id === next.occurrenceId);
  const original =
    occurrence &&
    computeReminderDate(occurrence.date, next.daysBefore, next.reminderTime, info.timezone);
  const snoozeId = newOperationId(
    `snooze-${original?.toISOString() ?? next.scheduledAt}-${profile.dbName}`,
  );
  const previousId = next.notificationId;
  return withActiveProfile(profile, async (db): Promise<SnoozeResult> => {
    const current = await db.getFirstAsync(
      'SELECT 1 FROM profile.notification_schedules WHERE local_notification_id = ?',
      previousId,
    );
    if (!current) return 'unavailable';
    const isAccepted = await scheduler.ensureScheduled(
      snoozeId,
      buildRequest(context, info, next.daysBefore, snoozeAt.toISOString()),
    );
    if (!isAccepted) return 'permission-denied';
    if (!(await scheduler.cancelScheduled(previousId))) {
      await scheduler.cancelScheduled(snoozeId);
      return 'unavailable';
    }
    await db.runAsync(
      `UPDATE profile.notification_schedules
       SET local_notification_id = ?, scheduled_at = ?, status = 'SCHEDULED'
       WHERE event_id = ? AND occurrence_id = ? AND days_before = ?`,
      snoozeId,
      snoozeAt.toISOString(),
      toLocalId(eventId),
      toLocalId(next.occurrenceId),
      next.daysBefore,
    );
    return 'snoozed';
  });
}
