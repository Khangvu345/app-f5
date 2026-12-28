import {
  newOperationId,
  queryAll,
  queryFirst,
  runInTransaction,
  toAmountX100,
  toLocalId,
  withProfileDb,
  type ProfileDb,
} from '@/services/storage/local-db';
import { guardedCreateEvent } from '@/services/storage/local-storage';
import type { LocalProfile } from '@/types/local-storage';

import { refreshEventReminders } from '../../notifications/api/reminders.api';
import { toDateKey } from '../../notifications/utils/reminderTime';
import type {
  CreateEventResult,
  EventDraft,
  EventRecord,
  EventType,
  OccurrenceItem,
  OccurrenceStatus,
  RecurrenceRule,
} from '../types/events.types';
import { daysInMonth, formatYmd, parseYmd, todayVn } from '../utils/dates';
import {
  hasErrors,
  isLeapDayRule,
  occasionTypeFor,
  ruleFromDraft,
  validateEventDraft,
  validateNewEventDraft,
} from '../utils/eventDraft';
import { occurrenceDates } from '../utils/occurrences';

import { buildCreateEventStatements } from './event-statements';

const NOW_SQL = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

/** Các năm dương lịch cần có lần diễn ra: năm hiện tại và năm kế tiếp. */
export function yearsToCover(today: string): number[] {
  const year = parseYmd(today).year;
  return [year, year + 1];
}

interface EventRow {
  id: string;
  title: string;
  eventType: EventType;
  calendarType: 'SOLAR' | 'LUNAR';
  day: number;
  month: number;
  year: number | null;
  isLeapMonth: number;
  frequency: 'NONE' | 'ANNUAL';
  leapDayPolicy: 'FEB28' | 'MAR01' | 'SKIP' | null;
  startDate: string | null;
  endDate: string | null;
  budgetX100: number | null;
  notes: string | null;
  timezone: string;
}

const EVENT_SELECT = `SELECT CAST(local_id AS TEXT) AS id, title, event_type AS eventType,
    calendar_type AS calendarType, original_day AS day, original_month AS month,
    original_year AS year, is_lunar_leap_month AS isLeapMonth,
    recurrence_frequency AS frequency, leap_day_policy AS leapDayPolicy,
    start_date AS startDate, end_date AS endDate,
    default_budget_x100 AS budgetX100, notes, timezone FROM events`;

function ruleFromRow(row: EventRow): RecurrenceRule {
  return {
    calendarType: row.calendarType,
    day: row.day,
    month: row.month,
    year: row.year,
    isLeapMonth: row.isLeapMonth === 1,
    isRecurring: row.frequency === 'ANNUAL',
    leapDayPolicy: row.leapDayPolicy,
    endDate: row.endDate,
  };
}

async function loadRecipients(
  profile: LocalProfile,
  eventId: string,
): Promise<EventRecord['recipients']> {
  const rows = await queryAll<{ id: string; name: string; isPrimary: number }>(
    profile,
    `SELECT CAST(r.local_id AS TEXT) AS id, r.name AS name, er.is_primary AS isPrimary
     FROM event_recipients er JOIN recipients r ON r.local_id = er.recipient_id
     WHERE er.event_id = ? AND r.deleted_at IS NULL ORDER BY er.is_primary DESC, r.name COLLATE NOCASE`,
    [toLocalId(eventId)],
  );
  return rows.map((row) => ({ id: row.id, name: row.name, isPrimary: row.isPrimary === 1 }));
}

export async function getEvent(profile: LocalProfile, id: string): Promise<EventRecord | null> {
  const row = await queryFirst<EventRow>(
    profile,
    `${EVENT_SELECT} WHERE local_id = ? AND deleted_at IS NULL`,
    [toLocalId(id)],
  );
  if (!row) return null;
  return {
    ...ruleFromRow(row),
    id: row.id,
    title: row.title,
    eventType: row.eventType,
    defaultBudget: row.budgetX100 === null ? null : row.budgetX100 / 100,
    notes: row.notes ?? '',
    timezone: row.timezone,
    recipients: await loadRecipients(profile, id),
  };
}

/**
 * Thêm các lần diễn ra còn thiếu cho một sự kiện (kèm thành viên). Không thêm lại ngày đã bị
 * xóa mềm hoặc bỏ qua.
 */
async function insertMissingOccurrences(
  db: ProfileDb,
  eventId: string,
  dates: readonly string[],
): Promise<void> {
  for (const date of dates) {
    const result = await db.runAsync(
      `INSERT INTO event_occurrences (event_id, anchor_recipient_id, nominal_date, local_date)
       SELECT local_id, anchor_recipient_id, ?, ? FROM events WHERE local_id = ? AND deleted_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM event_occurrences WHERE event_id = events.local_id AND local_date = ?)`,
      date,
      date,
      eventId,
      date,
    );
    if (result.changes === 0) continue;
    await db.runAsync(
      `INSERT INTO occurrence_recipients (occurrence_id, recipient_id)
       SELECT o.local_id, er.recipient_id FROM event_occurrences o
       JOIN event_recipients er ON er.event_id = o.event_id
       WHERE o.event_id = ? AND o.local_date = ?`,
      eventId,
      date,
    );
  }
}

async function ensureOccurrenceYears(profile: LocalProfile, years: number[]): Promise<void> {
  await runInTransaction(profile, async (db) => {
    const events = await db.getAllAsync<EventRow>(
      `${EVENT_SELECT} WHERE deleted_at IS NULL AND recurrence_frequency = 'ANNUAL'`,
    );
    for (const event of events) {
      const dates = occurrenceDates(ruleFromRow(event), years).filter(
        (date) => !event.startDate || date >= event.startDate,
      );
      await insertMissingOccurrences(db, event.id, dates);
    }
  });
}

export async function createEvent(
  profile: LocalProfile,
  draft: EventDraft,
  operationId: string = newOperationId('event'),
  today: string = todayVn(),
): Promise<CreateEventResult> {
  if (hasErrors(validateNewEventDraft(draft, today))) {
    throw new Error('Thông tin sự kiện chưa hợp lệ');
  }
  const dates = occurrenceDates(ruleFromDraft(draft), yearsToCover(today));
  if (!draft.isRecurring && dates.length === 0) throw new Error('Ngày sự kiện không hợp lệ');
  const result = await guardedCreateEvent({
    profile,
    operationId,
    statements: buildCreateEventStatements(draft, dates),
  });
  if (result.status === 'limit-reached') return { status: 'limit-reached' };
  return { status: 'created', eventId: result.localId };
}

// SQLite đã commit trước khi gọi hệ điều hành. Lỗi lịch không có nghĩa là mất thay đổi.
async function syncReminders(profile: LocalProfile, eventId: string) {
  try {
    await refreshEventReminders(profile, eventId);
    return true;
  } catch {
    return false;
  }
}

/** Sửa sự kiện: cập nhật dòng chính, thành viên và các lần diễn ra từ hôm nay trở đi. */
export async function updateEvent(
  profile: LocalProfile,
  id: string,
  draft: EventDraft,
  referenceDate?: string,
) {
  if (hasErrors(validateEventDraft(draft))) throw new Error('Thông tin sự kiện chưa hợp lệ');
  const eventId = toLocalId(id);
  const anchorId = toLocalId(draft.primaryRecipientId);
  const moved = new Map<string, string>();
  await runInTransaction(profile, async (db) => {
    const current = await db.getFirstAsync<EventRow>(
      `${EVENT_SELECT} WHERE local_id = ? AND deleted_at IS NULL`,
      eventId,
    );
    if (!current) throw new Error('Không tìm thấy sự kiện');
    const today = referenceDate ?? toDateKey(new Date(), current.timezone);
    const rule = ruleFromDraft({ ...draft, endDate: draft.endDate ?? current.endDate });
    // Cả khi mở lại tháng cũ, ensureOccurrenceYears không được áp quy tắc mới cho lịch sử.
    const hasRuleChanged =
      current.frequency !== 'ANNUAL' ||
      current.day !== rule.day ||
      current.month !== rule.month ||
      current.calendarType !== rule.calendarType ||
      Boolean(current.isLeapMonth) !== rule.isLeapMonth ||
      (isLeapDayRule(rule) && current.leapDayPolicy !== rule.leapDayPolicy);
    const startDate =
      draft.isRecurring &&
      hasRuleChanged &&
      (!current.startDate || current.startDate < today) &&
      (!rule.endDate || today <= rule.endDate)
        ? today
        : current.startDate;
    const years = new Set(yearsToCover(today));
    // Với chuỗi dương lịch đều hằng năm, giữ ID của dịp sắp tới khi dời
    // tháng 12 sang tháng 1 (hoặc ngược lại) qua ranh giới năm.
    const canShiftYears =
      draft.isRecurring &&
      current.frequency === 'ANNUAL' &&
      current.calendarType === 'SOLAR' &&
      rule.calendarType === 'SOLAR' &&
      current.leapDayPolicy !== 'SKIP' &&
      rule.leapDayPolicy !== 'SKIP' &&
      (!current.startDate || current.startDate <= today);
    const yearOffset = canShiftYears
      ? Number(formatYmd(parseYmd(today).year, rule.month, rule.day) < today) -
        Number(formatYmd(parseYmd(today).year, current.month, current.day) < today)
      : 0;
    if (draft.isRecurring) {
      const existingYears = await db.getAllAsync<{ year: number }>(
        `SELECT DISTINCT CAST(substr(local_date, 1, 4) AS INTEGER) AS year
         FROM event_occurrences WHERE event_id = ? AND local_date >= ? AND deleted_at IS NULL`,
        eventId,
        today,
      );
      for (const { year } of existingYears) years.add(year + yearOffset);
    }
    const wanted = occurrenceDates(rule, [...years]).filter(
      (date) => !draft.isRecurring || !startDate || date >= startDate,
    );
    if (!draft.isRecurring && wanted.length === 0) throw new Error('Ngày sự kiện không hợp lệ');
    const isSingleDateEdit = current.frequency === 'NONE' && !draft.isRecurring;
    const isEditable = (date: string) => isSingleDateEdit || date >= today;
    await db.runAsync(
      `UPDATE events SET anchor_recipient_id = ?, title = ?, event_type = ?, occasion_type = ?,
        calendar_type = ?, original_day = ?, original_month = ?, original_year = ?,
        is_lunar_leap_month = ?, recurrence_frequency = ?, leap_day_policy = ?,
        default_budget_x100 = ?, notes = ?, start_date = ?, updated_at = ${NOW_SQL}
       WHERE local_id = ? AND deleted_at IS NULL`,
      anchorId,
      draft.title.trim(),
      draft.eventType,
      occasionTypeFor(draft.eventType),
      draft.calendarType,
      draft.day,
      draft.month,
      draft.year,
      rule.isLeapMonth ? 1 : 0,
      draft.isRecurring ? 'ANNUAL' : 'NONE',
      isLeapDayRule(rule) ? (draft.leapDayPolicy ?? 'FEB28') : null,
      draft.defaultBudget === null ? null : toAmountX100(draft.defaultBudget),
      draft.notes.trim() === '' ? null : draft.notes.trim(),
      draft.isRecurring ? startDate : null,
      eventId,
    );
    await db.runAsync('DELETE FROM event_recipients WHERE event_id = ?', eventId);
    for (const recipientId of draft.recipientIds) {
      await db.runAsync(
        'INSERT INTO event_recipients (event_id, recipient_id, is_primary) VALUES (?, ?, ?)',
        eventId,
        toLocalId(recipientId),
        recipientId === draft.primaryRecipientId ? 1 : 0,
      );
    }
    // Chuyển ngày ngay trên bản ghi lần diễn ra để giữ khóa ngoại của quà và ngân sách.
    const rows = await db.getAllAsync<{
      id: string;
      date: string;
      deletedAt: string | null;
      status: OccurrenceStatus;
      hasLinks: number;
    }>(
      `SELECT CAST(o.local_id AS TEXT) AS id, o.local_date AS date, o.deleted_at AS deletedAt,
          o.status,
          (EXISTS(SELECT 1 FROM gifts WHERE occurrence_id = o.local_id)
           OR EXISTS(SELECT 1 FROM budgets WHERE occurrence_id = o.local_id)
           OR EXISTS(SELECT 1 FROM expenses WHERE occurrence_id = o.local_id)
           OR EXISTS(SELECT 1 FROM occurrence_tasks WHERE occurrence_id = o.local_id)) AS hasLinks
       FROM event_occurrences o WHERE o.event_id = ? ORDER BY o.local_date`,
      eventId,
    );
    // Không dời dịp một lần về ngày đã qua; giữ nguyên ngày cũ thì vẫn sửa được thông tin khác.
    if (
      !draft.isRecurring &&
      wanted[0] < today &&
      !rows.some((row) => row.deletedAt === null && row.date === wanted[0])
    ) {
      throw new Error('Ngày sự kiện đã qua');
    }
    const wantedDates = new Set(wanted.filter(isEditable));
    const occupied = new Set(rows.map((row) => row.date));
    const freeDates = [...wantedDates].filter((date) => !occupied.has(date));
    const obsolete = rows.filter(
      (row) => isEditable(row.date) && row.deletedAt === null && !wantedDates.has(row.date),
    );
    for (const row of obsolete) {
      // Ưu tiên lần diễn ra cùng năm; dịp một lần có thể dời sang năm khác.
      const index =
        !draft.isRecurring && obsolete.length === 1 && freeDates.length === 1
          ? 0
          : freeDates.findIndex(
              (date) => parseYmd(date).year === parseYmd(row.date).year + yearOffset,
            );
      if (
        index >= 0 &&
        (isSingleDateEdit || (row.status !== 'COMPLETED' && row.status !== 'CANCELLED'))
      ) {
        const [date] = freeDates.splice(index, 1);
        await db.runAsync(
          `UPDATE event_occurrences SET nominal_date = ?, local_date = ?, updated_at = ${NOW_SQL} WHERE local_id = ?`,
          date,
          date,
          row.id,
        );
        await db.runAsync(
          'UPDATE occurrence_tasks SET due_on = ? WHERE occurrence_id = ? AND due_on = ? AND completed_at IS NULL',
          date,
          row.id,
          row.date,
        );
        moved.set(row.id, date);
      } else if (row.hasLinks) {
        throw new Error(
          'Lần diễn ra đã gắn quà hoặc ngân sách. Hãy chọn ngày khác để giữ liên kết.',
        );
      } else {
        await db.runAsync(
          `UPDATE event_occurrences SET deleted_at = ${NOW_SQL} WHERE local_id = ?`,
          row.id,
        );
      }
    }
    // Lễ đã bị người dùng bỏ qua vẫn giữ nguyên; chỉ khôi phục ngày từng lưu trữ do sửa.
    for (const row of rows) {
      if (row.deletedAt && row.status !== 'SKIPPED' && wantedDates.has(row.date)) {
        await db.runAsync(
          'UPDATE event_occurrences SET deleted_at = NULL WHERE local_id = ?',
          row.id,
        );
      }
    }
    await insertMissingOccurrences(db, eventId, wanted);
    await db.runAsync(
      `UPDATE event_occurrences SET anchor_recipient_id = ?
       WHERE event_id = ? AND deleted_at IS NULL AND (local_date >= ? OR ? = 1)`,
      anchorId,
      eventId,
      today,
      isSingleDateEdit ? 1 : 0,
    );
    await db.runAsync(
      `DELETE FROM occurrence_recipients WHERE occurrence_id IN (
         SELECT local_id FROM event_occurrences
         WHERE event_id = ? AND deleted_at IS NULL AND (local_date >= ? OR ? = 1))`,
      eventId,
      today,
      isSingleDateEdit ? 1 : 0,
    );
    await db.runAsync(
      `INSERT INTO occurrence_recipients (occurrence_id, recipient_id)
       SELECT o.local_id, er.recipient_id FROM event_occurrences o
       JOIN event_recipients er ON er.event_id = o.event_id
       WHERE o.event_id = ? AND o.deleted_at IS NULL AND (o.local_date >= ? OR ? = 1)`,
      eventId,
      today,
      isSingleDateEdit ? 1 : 0,
    );
  });
  return { moved, isReminderSynced: await syncReminders(profile, id) };
}

export type DeleteScope = 'THIS' | 'ALL';

/** Xóa mềm: chỉ một lần diễn ra (đánh dấu SKIPPED) hoặc cả chuỗi sự kiện. */
export async function deleteEvent(
  profile: LocalProfile,
  eventId: string,
  scope: DeleteScope,
  occurrenceId: string | null,
): Promise<boolean> {
  if (scope === 'THIS') {
    if (!occurrenceId) throw new Error('Thiếu lần diễn ra cần xóa');
    await withProfileDb(profile, async (db) => {
      await db.runAsync(
        `UPDATE event_occurrences SET status = 'SKIPPED', deleted_at = ${NOW_SQL}
         WHERE local_id = ? AND event_id = ? AND deleted_at IS NULL`,
        toLocalId(occurrenceId),
        toLocalId(eventId),
      );
    });
    return syncReminders(profile, eventId);
  }
  await runInTransaction(profile, async (db) => {
    await db.runAsync(
      `UPDATE event_occurrences SET deleted_at = ${NOW_SQL} WHERE event_id = ? AND deleted_at IS NULL`,
      toLocalId(eventId),
    );
    await db.runAsync(
      `UPDATE events SET deleted_at = ${NOW_SQL} WHERE local_id = ? AND deleted_at IS NULL`,
      toLocalId(eventId),
    );
  });
  return syncReminders(profile, eventId);
}

interface OccurrenceRow {
  id: string;
  eventId: string;
  title: string;
  eventType: EventType;
  date: string;
  status: OccurrenceStatus;
  timezone: string;
  recipientNames: string | null;
  primaryName: string | null;
  openTasks: number;
  doneTasks: number;
}

const OCCURRENCE_SELECT = `SELECT CAST(o.local_id AS TEXT) AS id, CAST(o.event_id AS TEXT) AS eventId,
    COALESCE(o.title, e.title) AS title, e.event_type AS eventType, o.local_date AS date,
    o.status AS status, e.timezone,
    (SELECT group_concat(r.name, '||') FROM occurrence_recipients orr
       JOIN recipients r ON r.local_id = orr.recipient_id
       WHERE orr.occurrence_id = o.local_id AND r.deleted_at IS NULL) AS recipientNames,
    (SELECT r.name FROM recipients r WHERE r.local_id = o.anchor_recipient_id) AS primaryName,
    (SELECT count(*) FROM occurrence_tasks t
       WHERE t.occurrence_id = o.local_id AND t.completed_at IS NULL) AS openTasks,
    (SELECT count(*) FROM occurrence_tasks t
       WHERE t.occurrence_id = o.local_id AND t.completed_at IS NOT NULL) AS doneTasks
  FROM event_occurrences o JOIN events e ON e.local_id = o.event_id
  WHERE o.deleted_at IS NULL AND e.deleted_at IS NULL`;

function toOccurrence(row: OccurrenceRow): OccurrenceItem {
  return {
    id: row.id,
    eventId: row.eventId,
    title: row.title,
    eventType: row.eventType,
    date: row.date,
    status: row.status,
    timezone: row.timezone,
    recipientNames: row.recipientNames ? row.recipientNames.split('||') : [],
    primaryRecipientName: row.primaryName ?? '',
    openTaskCount: row.openTasks,
    doneTaskCount: row.doneTasks,
  };
}

/** Các lần diễn ra trong khoảng ngày [from, to] (bao gồm hai đầu), sắp theo ngày. */
export async function listOccurrencesBetween(
  profile: LocalProfile,
  from: string,
  to: string,
): Promise<OccurrenceItem[]> {
  if (from > to) return [];
  const firstYear = parseYmd(from).year;
  const lastYear = parseYmd(to).year;
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index);
  await ensureOccurrenceYears(profile, years);
  const rows = await queryAll<OccurrenceRow>(
    profile,
    `${OCCURRENCE_SELECT} AND o.local_date BETWEEN ? AND ? ORDER BY o.local_date, o.local_id`,
    [from, to],
  );
  return rows.map(toOccurrence);
}

export async function getOccurrence(
  profile: LocalProfile,
  occurrenceId: string,
): Promise<OccurrenceItem | null> {
  const row = await queryFirst<OccurrenceRow>(profile, `${OCCURRENCE_SELECT} AND o.local_id = ?`, [
    toLocalId(occurrenceId),
  ]);
  return row ? toOccurrence(row) : null;
}

/** Lần diễn ra sắp tới của sự kiện; nếu không còn thì lần gần nhất đã qua. */
export async function getFocusOccurrence(
  profile: LocalProfile,
  eventId: string,
  today: string = todayVn(),
): Promise<OccurrenceItem | null> {
  const upcoming = await queryFirst<OccurrenceRow>(
    profile,
    `${OCCURRENCE_SELECT} AND o.event_id = ? AND o.local_date >= ? ORDER BY o.local_date LIMIT 1`,
    [toLocalId(eventId), today],
  );
  if (upcoming) return toOccurrence(upcoming);
  const past = await queryFirst<OccurrenceRow>(
    profile,
    `${OCCURRENCE_SELECT} AND o.event_id = ? ORDER BY o.local_date DESC LIMIT 1`,
    [toLocalId(eventId)],
  );
  return past ? toOccurrence(past) : null;
}

export async function countActiveEvents(profile: LocalProfile): Promise<number> {
  const row = await queryFirst<{ count: number }>(
    profile,
    'SELECT count(*) AS count FROM events WHERE deleted_at IS NULL',
  );
  return row?.count ?? 0;
}

/** Các lần diễn ra trong tháng (dùng chấm trên lưới lịch). */
export async function listOccurrencesInMonth(
  profile: LocalProfile,
  year: number,
  month: number,
): Promise<OccurrenceItem[]> {
  return listOccurrencesBetween(
    profile,
    formatYmd(year, month, 1),
    formatYmd(year, month, daysInMonth(year, month)),
  );
}
