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
  saveLocalAccountSettings,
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
  hasSyncIssue: number;
}

interface ScheduleRow {
  occurrenceId: string;
  daysBefore: ReminderDays;
  notificationId: string | null;
  scheduledAt: string;
  pendingSnoozeId: string | null;
  status: 'PENDING' | 'SCHEDULED' | 'CANCEL_PENDING';
}

const RULE_SELECT = `SELECT CAST(local_id AS TEXT) AS id, CAST(event_id AS TEXT) AS eventId,
    days_before AS daysBefore, reminder_time AS reminderTime, enabled AS isEnabled,
    deleted_at AS deletedAt,
    EXISTS(SELECT 1 FROM notification_schedules s
      WHERE s.event_id = r.event_id AND s.days_before = r.days_before) AS hasHistory,
    EXISTS(SELECT 1 FROM notification_schedules s
      WHERE s.event_id = r.event_id AND s.days_before = r.days_before
        AND (s.status = 'CANCEL_PENDING' OR
          (s.status IN ('PENDING', 'FAILED') AND julianday(s.scheduled_at) > julianday('now')
            AND EXISTS (SELECT 1 FROM event_occurrences o WHERE o.local_id = s.occurrence_id
              AND o.deleted_at IS NULL AND o.local_date >= date('now', '-1 day'))))) AS hasSyncIssue
  FROM reminder_rules r WHERE r.event_id = ?`;

const ACTIVE_SCHEDULE_SELECT = `SELECT CAST(occurrence_id AS TEXT) AS occurrenceId,
    days_before AS daysBefore, local_notification_id AS notificationId, scheduled_at AS scheduledAt,
    pending_snooze_id AS pendingSnoozeId, status
  FROM notification_schedules
  WHERE event_id = ? AND status IN ('SCHEDULED', 'PENDING', 'CANCEL_PENDING')`;

function toRule(row: RuleRow): ReminderRule {
  return {
    id: row.id,
    eventId: row.eventId,
    daysBefore: row.daysBefore,
    reminderTime: row.reminderTime,
    isEnabled: row.isEnabled === 1,
    ...(row.hasSyncIssue ? { hasSyncIssue: true } : {}),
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

export async function listKnownReminderDays(
  profile: LocalProfile,
  eventId: string,
): Promise<ReminderDays[]> {
  const rows = await queryAll<RuleRow>(profile, RULE_SELECT, [toLocalId(eventId)]);
  return rows.filter((row) => row.hasHistory).map((row) => row.daysBefore);
}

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
       -- Đã xong mọi việc chuẩn bị thì không nhắc nữa; bỏ đánh dấu sẽ đặt lại lịch.
       AND NOT (
         EXISTS (SELECT 1 FROM occurrence_tasks t WHERE t.occurrence_id = event_occurrences.local_id)
         AND NOT EXISTS (SELECT 1 FROM occurrence_tasks t
           WHERE t.occurrence_id = event_occurrences.local_id AND t.completed_at IS NULL)
       )
       AND (local_date >= ? OR EXISTS (
         SELECT 1 FROM notification_schedules s WHERE s.occurrence_id = event_occurrences.local_id
           AND (s.pending_snooze_id IS NOT NULL OR (s.status = 'SCHEDULED'
             AND s.local_notification_id LIKE 'snooze-%' AND julianday(s.scheduled_at) > julianday(?)))
       )) ORDER BY local_date`,
    [toLocalId(eventId), toDateKey(now, event.timezone), now.toISOString()],
  );

  return { eventId, title: event.title, timezone: event.timezone, upcoming };
}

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
  remindersEnabled: boolean;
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
  schedules: readonly ScheduleRow[],
): DesiredSchedule[] {
  if (!input.isEnabled) return [];

  return info.upcoming.flatMap((occurrence) => {
    const fireAt = computeReminderDate(
      occurrence.date,
      input.daysBefore,
      input.reminderTime,
      info.timezone,
    );

    if (!fireAt) return [];

    const slot = { occurrenceId: occurrence.id, fireAt: fireAt.toISOString() };
    const isStillSnoozed = schedules.some(
      (row) =>
        row.daysBefore === input.daysBefore &&
        row.status === 'SCHEDULED' &&
        sameSchedule(row, slot) &&
        Date.parse(row.scheduledAt) > now.getTime(),
    );

    return fireAt > now || isStillSnoozed ? [slot] : [];
  });
}

async function makeContext(
  profile: LocalProfile,
  eventId: string,
  options: ReminderApiOptions,
): Promise<SaveContext> {
  const settings = await readLocalAccountSettings(profile);

  return {
    profile,
    eventId: toLocalId(eventId),
    scheduler: options.scheduler ?? notificationScheduler,
    isPrivate: options.isPrivate ?? settings.notificationPrivacy,
    remindersEnabled: settings.remindersEnabled ?? true,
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
  restoreScheduled = false,
): Promise<SaveRemindersResult> {
  const info = await getReminderEventInfo(context.profile, context.eventId, context.now);
  const existing = await queryAll<RuleRow>(context.profile, RULE_SELECT, [context.eventId]);
  const loadSchedules = () =>
    queryAll<ScheduleRow>(context.profile, ACTIVE_SCHEDULE_SELECT, [context.eventId]);

  let schedules = await loadSchedules();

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

  const pendingSnoozes = schedules.filter((row) => row.pendingSnoozeId);

  for (const row of pendingSnoozes) {
    const input = rules.get(row.daysBefore);
    const occurrence = info?.upcoming.find((item) => item.id === row.occurrenceId);
    const nominal =
      info &&
      input?.isEnabled &&
      occurrence &&
      computeReminderDate(occurrence.date, row.daysBefore, input.reminderTime, info.timezone);

    const isApplicable =
      context.remindersEnabled &&
      nominal &&
      row.pendingSnoozeId?.startsWith(`snooze-${nominal.toISOString()}-`);

    if ((await finishSnooze(context, row, isApplicable ? info : null)) === 'unavailable') {
      throw new Error('Chưa đối soát được lịch hoãn, vui lòng thử lại');
    }
  }

  if (pendingSnoozes.length) schedules = await loadSchedules();

  const slotsByDay = new Map(
    [...rules.values()].map((input) => [
      input.daysBefore,
      context.remindersEnabled && info ? desiredSchedules(info, input, context.now, schedules) : [],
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

      if (previous?.status === 'SCHEDULED') {
        const { notificationId, scheduledAt } = previous;

        if (
          restoreScheduled &&
          context.scheduler.restoreScheduled &&
          notificationId &&
          Date.parse(scheduledAt) > context.now.getTime()
        ) {
          const request = buildRequest(context, info, input.daysBefore, scheduledAt);

          await withActiveProfile(context.profile, async () => {
            await context.scheduler.restoreScheduled?.(notificationId, request);
          }).catch(() => undefined);
        }

        continue;
      }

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

    if (result.outcome !== 'limit-reached' && result.outcome !== 'schedule-pending') {
      return result;
    }

    await reconcileReminders(context.scheduler).catch(() => undefined);

    const retried = await apply();

    if (retried.outcome === 'limit-reached' && (await getReminderTrialRemaining(profile)) !== 0) {
      return { outcome: 'schedule-pending' };
    }

    return retried;
  });
}

export async function refreshEventReminders(
  profile: LocalProfile,
  eventId: string,
  options: ReminderApiOptions & { restoreScheduled?: boolean } = {},
): Promise<void> {
  const context = await makeContext(profile, eventId, options);

  await serializeReminders(context, async () => {
    const result = await applyReminderRules(context, null, options.restoreScheduled);

    if (result.outcome === 'limit-reached') {
      throw new Error('Đã hết lượt nhắc nhở dùng thử.');
    }
    if (result.outcome === 'permission-denied') {
      throw new Error(
        'Bạn chưa cấp quyền thông báo. Vui lòng bật quyền thông báo trong cài đặt thiết bị.',
      );
    }
  });
}

export async function refreshProfileReminders(
  profile: LocalProfile,
  options: ReminderApiOptions = {},
): Promise<void> {
  const events = await queryAll<{ id: string }>(
    profile,
    `
    SELECT CAST(event_id AS TEXT) AS id FROM reminder_rules WHERE deleted_at IS NULL
    UNION
    SELECT CAST(event_id AS TEXT) AS id FROM notification_schedules
      WHERE status IN ('PENDING', 'SCHEDULED', 'CANCEL_PENDING')`,
  );

  for (const { id } of events) {
    await refreshEventReminders(profile, id, { ...options, restoreScheduled: true }).catch(
      () => undefined,
    );
  }
}
export async function refreshProfileReminderPrivacy(
  profile: LocalProfile,
  isPrivate: boolean,
  options: ReminderApiOptions = {},
): Promise<void> {
  const scheduler = options.scheduler ?? notificationScheduler;

  const events = await queryAll<{ id: string }>(
    profile,
    `SELECT CAST(event_id AS TEXT) AS id
     FROM reminder_rules
     UNION
     SELECT CAST(event_id AS TEXT) AS id
     FROM notification_schedules
     WHERE status IN ('PENDING', 'SCHEDULED', 'CANCEL_PENDING')`,
  );

  const errors: unknown[] = [];

  for (const { id } of events) {
    try {
      const context = await makeContext(profile, id, {
        ...options,
        scheduler,
        isPrivate,
      });

      await serializeReminders(context, async () => {
        const info = await getReminderEventInfo(profile, id, context.now);

        let schedules = await queryAll<ScheduleRow>(profile, ACTIVE_SCHEDULE_SELECT, [
          context.eventId,
        ]);

        for (const row of schedules) {
          if (!row.pendingSnoozeId) continue;

          try {
            const result = await finishSnooze(context, row, context.remindersEnabled ? info : null);

            if (result === 'unavailable') {
              throw new Error('Không thể cập nhật lịch nhắc hoãn');
            }
          } catch (error) {
            errors.push(error);
          }
        }

        schedules = await queryAll<ScheduleRow>(profile, ACTIVE_SCHEDULE_SELECT, [context.eventId]);

        for (const row of schedules) {
          if (!row.notificationId) continue;

          try {
            const notificationId = row.notificationId;
            const scheduledTime = Date.parse(row.scheduledAt);
            const isExpired =
              !Number.isFinite(scheduledTime) || scheduledTime <= context.now.getTime();

            await runInTransaction(profile, async (db) => {
              await db.runAsync(
                `UPDATE notification_schedules
                 SET status = 'CANCEL_PENDING'
                 WHERE event_id = ?
                   AND occurrence_id = ?
                   AND days_before = ?
                   AND local_notification_id = ?`,
                context.eventId,
                row.occurrenceId,
                row.daysBefore,
                notificationId,
              );
            });

            const isCancelled = await scheduler.cancelScheduled(notificationId);

            if (!isCancelled) {
              throw new Error('Không thể hủy lịch nhắc cũ');
            }

            if (isExpired || !info || !context.remindersEnabled) {
              await runInTransaction(profile, async (db) => {
                await db.runAsync(
                  `UPDATE notification_schedules
                   SET status = 'CANCELLED',
                       local_notification_id = NULL
                   WHERE event_id = ?
                     AND occurrence_id = ?
                     AND days_before = ?
                     AND local_notification_id = ?`,
                  context.eventId,
                  row.occurrenceId,
                  row.daysBefore,
                  notificationId,
                );
              });

              continue;
            }

            await runInTransaction(profile, async (db) => {
              await db.runAsync(
                `UPDATE notification_schedules
                 SET status = 'PENDING'
                 WHERE event_id = ?
                   AND occurrence_id = ?
                   AND days_before = ?
                   AND local_notification_id = ?`,
                context.eventId,
                row.occurrenceId,
                row.daysBefore,
                notificationId,
              );
            });

            const isAccepted = await scheduler.ensureScheduled(
              notificationId,
              buildRequest(context, info, row.daysBefore, row.scheduledAt),
            );

            if (!isAccepted) {
              throw new Error('Không thể đặt lại lịch nhắc theo chế độ riêng tư mới');
            }

            await runInTransaction(profile, async (db) => {
              await db.runAsync(
                `UPDATE notification_schedules
                 SET status = 'SCHEDULED'
                 WHERE event_id = ?
                   AND occurrence_id = ?
                   AND days_before = ?
                   AND local_notification_id = ?`,
                context.eventId,
                row.occurrenceId,
                row.daysBefore,
                notificationId,
              );
            });
          } catch (error) {
            errors.push(error);
          }
        }
      });
    } catch (error) {
      errors.push(error);
    }
  }

  if (errors.length > 0) {
    throw new AggregateError(errors, 'Không thể đồng bộ chế độ riêng tư cho toàn bộ lịch nhắc');
  }
}

export async function setProfileRemindersEnabled(
  profile: LocalProfile,
  enabled: boolean,
  options: ReminderApiOptions = {},
): Promise<void> {
  const scheduler = options.scheduler ?? notificationScheduler;

  await saveLocalAccountSettings(profile, {
    remindersEnabled: enabled,
  });

  const errors: unknown[] = [];

  try {
    await reconcileReminders(scheduler);
  } catch (error) {
    errors.push(error);
  }

  const events = await queryAll<{ id: string }>(
    profile,
    `SELECT CAST(event_id AS TEXT) AS id
     FROM reminder_rules
     UNION
     SELECT CAST(event_id AS TEXT) AS id
     FROM notification_schedules
     WHERE status IN ('PENDING', 'SCHEDULED', 'CANCEL_PENDING')`,
  );

  for (const { id } of events) {
    try {
      await refreshEventReminders(profile, id, {
        ...options,
        scheduler,
        restoreScheduled: enabled,
      });
    } catch (error) {
      errors.push(error);
    }
  }

  if (errors.length > 0) {
    throw new AggregateError(errors, 'Không thể đồng bộ toàn bộ lịch nhắc');
  }
}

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

type SnoozeSlot = Pick<ScheduleRow, 'occurrenceId' | 'daysBefore'>;

async function finishSnooze(
  context: SaveContext,
  slot: SnoozeSlot,
  info: ReminderEventInfo | null,
): Promise<SnoozeResult> {
  return withActiveProfile(context.profile, async (db) => {
    const key = [context.eventId, slot.occurrenceId, slot.daysBefore];

    const pending = await db.getFirstAsync<{
      oldId: string;
      oldTime: string;
      newId: string;
      newTime: string;
    }>(
      `SELECT local_notification_id AS oldId, scheduled_at AS oldTime,
         pending_snooze_id AS newId, pending_snooze_at AS newTime
       FROM profile.notification_schedules
       WHERE event_id = ? AND occurrence_id = ? AND days_before = ? AND pending_snooze_id IS NOT NULL`,
      ...key,
    );

    if (!pending) return 'nothing-to-snooze';

    let notificationId: string | null = pending.oldId;
    let scheduledAt = pending.oldTime;
    let status = 'SCHEDULED';
    let outcome: SnoozeResult = 'nothing-to-snooze';

    if (!info) {
      if (!(await context.scheduler.cancelScheduled(pending.newId))) return 'unavailable';
    } else {
      if (!(await context.scheduler.cancelScheduled(pending.oldId))) return 'unavailable';

      const isFuture =
        Number.isFinite(Date.parse(pending.newTime)) &&
        Date.parse(pending.newTime) > context.now.getTime();

      if (!isFuture) {
        if (!(await context.scheduler.cancelScheduled(pending.newId))) {
          return 'unavailable';
        }
      } else {
        const isAccepted = await context.scheduler.ensureScheduled(
          pending.newId,
          buildRequest(context, info, slot.daysBefore, pending.newTime),
        );

        if (isAccepted) {
          notificationId = pending.newId;
          scheduledAt = pending.newTime;
          outcome = 'snoozed';
        } else {
          const isRestored =
            Date.parse(pending.oldTime) > context.now.getTime() &&
            (await context.scheduler.ensureScheduled(
              pending.oldId,
              buildRequest(context, info, slot.daysBefore, pending.oldTime),
            ));

          if (!isRestored) {
            notificationId = null;
            status = 'FAILED';
          }

          outcome = 'permission-denied';
        }
      }
    }

    await db.runAsync(
      `UPDATE profile.notification_schedules SET pending_snooze_id = NULL, pending_snooze_at = NULL,
         local_notification_id = ?, scheduled_at = ?, status = ?
       WHERE event_id = ? AND occurrence_id = ? AND days_before = ?`,
      notificationId,
      scheduledAt,
      status,
      ...key,
    );

    return outcome;
  });
}

export async function snoozeNextReminder(
  profile: LocalProfile,
  eventId: string,
  option: SnoozeOption,
  options: ReminderApiOptions = {},
): Promise<SnoozeResult> {
  const context = await makeContext(profile, eventId, options);

  return serializeReminders(context, async (): Promise<SnoozeResult> => {
    if (!context.remindersEnabled) return 'nothing-to-snooze';

    const info = await getReminderEventInfo(profile, context.eventId, context.now);
    if (!info) return 'nothing-to-snooze';

    const slot = await withActiveProfile(profile, async (db) => {
      const next = await db.getFirstAsync<
        SnoozeSlot & { reminderTime: string; pendingSnoozeId: string | null }
      >(
        `SELECT CAST(s.occurrence_id AS TEXT) AS occurrenceId, s.days_before AS daysBefore,
           s.pending_snooze_id AS pendingSnoozeId, r.reminder_time AS reminderTime
         FROM profile.notification_schedules s JOIN profile.reminder_rules r
           ON r.event_id = s.event_id AND r.days_before = s.days_before
         WHERE s.event_id = ? AND s.status = 'SCHEDULED' AND r.enabled = 1 AND r.deleted_at IS NULL
           AND (s.pending_snooze_id IS NOT NULL OR julianday(s.scheduled_at) > julianday(?))
         ORDER BY (s.pending_snooze_id IS NOT NULL) DESC, s.scheduled_at LIMIT 1`,
        context.eventId,
        context.now.toISOString(),
      );

      if (!next) return 'nothing-to-snooze' as const;

      const occurrence = info.upcoming.find((item) => item.id === next.occurrenceId);
      const nominal =
        occurrence &&
        computeReminderDate(occurrence.date, next.daysBefore, next.reminderTime, info.timezone);

      if (next.pendingSnoozeId) {
        return {
          ...next,
          isApplicable:
            !!nominal && next.pendingSnoozeId.startsWith(`snooze-${nominal.toISOString()}-`),
        };
      }

      const target = computeSnoozeDate(option, context.now, next.reminderTime);
      if (!nominal || !target) return 'unavailable' as const;

      const newId = newOperationId(`snooze-${nominal.toISOString()}-${profile.dbName}`);

      await db.runAsync(
        `UPDATE profile.notification_schedules SET pending_snooze_id = ?, pending_snooze_at = ?
         WHERE event_id = ? AND occurrence_id = ? AND days_before = ?`,
        newId,
        target.toISOString(),
        context.eventId,
        next.occurrenceId,
        next.daysBefore,
      );

      return { ...next, isApplicable: true };
    });

    return typeof slot === 'string'
      ? slot
      : finishSnooze(context, slot, slot.isApplicable ? info : null);
  });
}
