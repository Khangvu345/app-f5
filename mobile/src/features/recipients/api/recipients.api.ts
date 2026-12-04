import {
  type ProfileDb,
  withProfileDb,
  newOperationId,
  queryAll,
  queryFirst,
  runInTransaction,
  toLocalId,
} from '@/services/storage/local-db';
import { guardedCreate } from '@/services/storage/local-storage';
import type { LocalProfile } from '@/types/local-storage';

import type {
  AgeGroup,
  CreateOutcome,
  DeleteImpact,
  GiftIdea,
  GivenGift,
  RecipientDetail,
  RecipientFormValues,
  RecipientListItem,
  RecipientSummary,
  Relationship,
} from '../types/recipients.types';
import { planPreferenceSync, type ExistingPreference } from '../utils/preferenceSync';
import { pickNextOccasion, todayIso, type UpcomingOccurrence } from '../utils/recipientDates';
import {
  buildCreateStatements,
  changesKnownBirth,
  hasErrors,
  normalizeTags,
  parseBirth,
  validateForm,
  type BirthParts,
} from '../utils/recipientForm';

interface RecipientRow {
  id: string;
  name: string;
  relationship: Relationship | null;
  birth_day: number | null;
  birth_month: number | null;
}

interface OccurrenceRow {
  recipient_id: string;
  local_date: string;
  title: string;
}

/** Không cho xóa khi người nhận còn nằm trong sự kiện hoặc quà. */
export class RecipientInUseError extends Error {
  readonly impact: DeleteImpact;

  constructor(impact: DeleteImpact) {
    super('Người nhận vẫn còn trong sự kiện hoặc quà');
    this.name = 'RecipientInUseError';
    this.impact = impact;
  }
}

const RECIPIENT_COLUMNS =
  'CAST(local_id AS TEXT) AS id, name, relationship, birth_day, birth_month';

/** Dịp sắp tới (chỉ đọc từ bảng sự kiện) của mọi người nhận, sớm nhất trước. */
const UPCOMING_OCCURRENCES_SQL = `
  SELECT CAST(orr.recipient_id AS TEXT) AS recipient_id, o.local_date AS local_date,
         coalesce(nullif(trim(o.title), ''), e.title) AS title
  FROM occurrence_recipients orr
  JOIN event_occurrences o ON o.local_id = orr.occurrence_id AND o.deleted_at IS NULL
       AND o.status NOT IN ('CANCELLED', 'SKIPPED', 'COMPLETED')
  JOIN events e ON e.local_id = o.event_id AND e.deleted_at IS NULL
  WHERE o.local_date >= ?
  ORDER BY o.local_date ASC`;

function firstOccurrenceByRecipient(rows: OccurrenceRow[]): Map<string, UpcomingOccurrence> {
  const map = new Map<string, UpcomingOccurrence>();
  for (const row of rows) {
    if (!map.has(row.recipient_id)) {
      map.set(row.recipient_id, { date: row.local_date, title: row.title });
    }
  }
  return map;
}

/** Danh sách đầy đủ, sắp theo dịp gần nhất (người chưa có dịp xếp cuối, theo tên). */
export async function listRecipientItems(profile: LocalProfile): Promise<RecipientListItem[]> {
  const today = todayIso();
  const [rows, occurrences] = await Promise.all([
    queryAll<RecipientRow>(
      profile,
      `SELECT ${RECIPIENT_COLUMNS} FROM recipients WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE`,
    ),
    queryAll<OccurrenceRow>(profile, UPCOMING_OCCURRENCES_SQL, [today]),
  ]);
  const byRecipient = firstOccurrenceByRecipient(occurrences);
  return rows
    .map((row) => ({
      id: row.id,
      name: row.name,
      relationship: row.relationship,
      nextOccasion: pickNextOccasion(
        today,
        byRecipient.get(row.id) ?? null,
        row.birth_day,
        row.birth_month,
      ),
    }))
    .sort((a, b) => {
      if (a.nextOccasion && b.nextOccasion) {
        return a.nextOccasion.date.localeCompare(b.nextOccasion.date);
      }
      if (a.nextOccasion) return -1;
      if (b.nextOccasion) return 1;
      return 0;
    });
}

/** Hợp đồng chia sẻ: chỉ người chưa xóa mềm. */
export async function listRecipientSummaries(profile: LocalProfile): Promise<RecipientSummary[]> {
  return queryAll<RecipientSummary>(
    profile,
    `SELECT CAST(local_id AS TEXT) AS id, name, relationship FROM recipients
     WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE`,
  );
}

export async function getRecipientSummary(
  profile: LocalProfile,
  id: string,
): Promise<RecipientSummary | null> {
  return queryFirst<RecipientSummary>(
    profile,
    `SELECT CAST(local_id AS TEXT) AS id, name, relationship FROM recipients
     WHERE local_id = ? AND deleted_at IS NULL`,
    [toLocalId(id)],
  );
}

interface DetailRow extends RecipientRow {
  age: number | null;
  gender: string | null;
  age_group: AgeGroup | null;
  birth_year: number | null;
  notes: string | null;
}

interface PreferenceRow {
  id: string;
  value: string;
  polarity: string;
  is_live: number;
}

async function listPreferences(profile: LocalProfile, id: string): Promise<ExistingPreference[]> {
  const rows = await queryAll<PreferenceRow>(
    profile,
    `SELECT CAST(local_id AS TEXT) AS id, value, polarity,
            CASE WHEN deleted_at IS NULL AND is_active = 1 THEN 1 ELSE 0 END AS is_live
     FROM recipient_preferences WHERE recipient_id = ? ORDER BY local_id`,
    [toLocalId(id)],
  );
  return rows.map((row) => ({
    id: row.id,
    value: row.value,
    polarity: row.polarity,
    isLive: row.is_live === 1,
  }));
}

export async function getRecipientDetail(
  profile: LocalProfile,
  id: string,
): Promise<RecipientDetail | null> {
  const row = await queryFirst<DetailRow>(
    profile,
    `SELECT ${RECIPIENT_COLUMNS}, age_group, birth_year, gender, notes,
       (SELECT age FROM v_recipient_ages WHERE recipient_id = recipients.local_id) AS age FROM recipients
     WHERE local_id = ? AND deleted_at IS NULL`,
    [toLocalId(id)],
  );
  if (!row) return null;
  const today = todayIso();
  const [preferences, occupations, occurrences] = await Promise.all([
    listPreferences(profile, id),
    queryAll<{ value: string }>(
      profile,
      'SELECT value FROM recipient_occupations WHERE recipient_id = ? ORDER BY value COLLATE NOCASE',
      [id],
    ),
    queryAll<OccurrenceRow>(profile, UPCOMING_OCCURRENCES_SQL, [today]),
  ]);
  const own = firstOccurrenceByRecipient(occurrences).get(row.id) ?? null;
  const live = preferences.filter((item) => item.isLive);
  return {
    id: row.id,
    name: row.name,
    relationship: row.relationship,
    ageGroup: row.age_group,
    age: row.age,
    gender: row.gender,
    occupations: occupations.map((item) => item.value),
    birthDay: row.birth_day,
    birthMonth: row.birth_month,
    birthYear: row.birth_year,
    notes: row.notes,
    likes: live.filter((item) => item.polarity === 'LIKE').map((item) => item.value),
    avoids: live.filter((item) => item.polarity === 'AVOID').map((item) => item.value),
    nextOccasion: pickNextOccasion(today, own, row.birth_day, row.birth_month),
  };
}

interface GivenGiftRow {
  id: string;
  name: string;
  given_on: string | null;
  occasion: string | null;
  prices_json: string;
  note: string | null;
}

/** Quà đã tặng (status GIVEN) của người nhận, mới nhất trước. Chỉ đọc. */
export async function listGivenGifts(
  profile: LocalProfile,
  id: string,
  limit?: number,
): Promise<GivenGift[]> {
  const rows = await queryAll<GivenGiftRow>(
    profile,
    `SELECT CAST(g.local_id AS TEXT) AS id, g.name AS name, g.given_on AS given_on,
            coalesce(nullif(trim(o.title), ''), e.title) AS occasion,
            (SELECT json_group_object(currency, total) FROM (
               SELECT currency, CAST(SUM(amount_x100) AS TEXT) AS total
               FROM expenses WHERE gift_id = g.local_id AND expense_type = 'GIFT' AND deleted_at IS NULL
               GROUP BY currency ORDER BY currency
             )) AS prices_json, g.note AS note
     FROM gifts g
     LEFT JOIN event_occurrences o ON o.local_id = g.occurrence_id
     LEFT JOIN events e ON e.local_id = o.event_id
     WHERE g.recipient_id = ? AND g.status = 'GIVEN' AND g.deleted_at IS NULL
     ORDER BY g.given_on DESC, g.local_id DESC LIMIT ?`,
    [toLocalId(id), limit ?? -1],
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    givenOn: row.given_on,
    occasion: row.occasion,
    pricesByCurrency: JSON.parse(row.prices_json) as Record<string, string>,
    note: row.note,
  }));
}

export async function listGiftIdeas(profile: LocalProfile, id: string): Promise<GiftIdea[]> {
  return queryAll<GiftIdea>(
    profile,
    `SELECT CAST(local_id AS TEXT) AS id, name, status FROM gifts
     WHERE recipient_id = ? AND status IN ('IDEA', 'CONSIDERING', 'SELECTED') AND deleted_at IS NULL
     ORDER BY local_id DESC`,
    [toLocalId(id)],
  );
}

export async function createRecipient(
  profile: LocalProfile,
  values: RecipientFormValues,
  operationId: string = newOperationId('recipient'),
): Promise<CreateOutcome> {
  const result = await guardedCreate({
    profile,
    kind: 'recipient',
    operationId,
    statements: buildCreateStatements(values),
  });
  return result === 'limit-reached' ? 'limit-reached' : 'created';
}

async function updateOccupations(db: ProfileDb, localId: string, occupations: string[]) {
  const existing = await db.getAllAsync<{ value: string }>(
    'SELECT value FROM recipient_occupations WHERE recipient_id = ?',
    localId,
  );
  const wanted = new Set(normalizeTags(occupations));
  for (const { value } of existing) {
    if (!wanted.delete(value)) {
      await db.runAsync(
        'DELETE FROM recipient_occupations WHERE recipient_id = ? AND value = ?',
        localId,
        value,
      );
    }
  }
  for (const value of wanted) {
    await db.runAsync(
      'INSERT INTO recipient_occupations(recipient_id, value) VALUES (?, ?)',
      localId,
      value,
    );
  }
}

export async function updateRecipient(
  profile: LocalProfile,
  id: string,
  values: RecipientFormValues,
  confirmedBirth?: BirthParts,
): Promise<void> {
  const localId = toLocalId(id);
  const { parts } = parseBirth(values.birthDay, values.birthMonth, values.birthYear);
  const notes = values.notes.trim();
  await runInTransaction(profile, async (db) => {
    const previous = await db.getFirstAsync<BirthParts & { gender: string | null }>(
      'SELECT gender, birth_day AS day, birth_month AS month, birth_year AS year FROM recipients WHERE local_id = ? AND deleted_at IS NULL',
      localId,
    );
    if (!previous) throw new Error('Không tìm thấy người nhận.');
    const errors = validateForm(values, previous);
    if (hasErrors(errors)) throw new Error(Object.values(errors)[0]);
    if (
      changesKnownBirth(previous, parts) &&
      (!confirmedBirth ||
        previous.day !== confirmedBirth.day ||
        previous.month !== confirmedBirth.month ||
        previous.year !== confirmedBirth.year)
    ) {
      throw new Error('Ngày sinh đã thay đổi. Hãy tải lại và xác nhận ngày sinh trước khi lưu.');
    }
    // `local_rev` và `updated_at` do trigger `recipients_content_changed` cập nhật.
    await db.runAsync(
      `UPDATE recipients SET name = ?, relationship = ?, age_group = ?, birth_day = ?,
         birth_month = ?, birth_year = ?, gender = ?, notes = ? WHERE local_id = ? AND deleted_at IS NULL`,
      values.name.trim(),
      values.relationship,
      values.ageGroup,
      parts.day,
      parts.month,
      parts.year,
      values.gender === undefined ? previous.gender : values.gender.trim() || null,
      notes ? notes : null,
      localId,
    );
    if (values.occupations !== undefined) await updateOccupations(db, localId, values.occupations);
    const rows = await db.getAllAsync<PreferenceRow>(
      `SELECT CAST(local_id AS TEXT) AS id, value, polarity,
              CASE WHEN deleted_at IS NULL AND is_active = 1 THEN 1 ELSE 0 END AS is_live
       FROM recipient_preferences WHERE recipient_id = ?`,
      localId,
    );
    const plan = planPreferenceSync(
      rows.map((row) => ({
        id: row.id,
        value: row.value,
        polarity: row.polarity,
        isLive: row.is_live === 1,
      })),
      values.likes,
      values.avoids,
    );
    for (const { id, value } of plan.revise) {
      await db.runAsync(
        'UPDATE recipient_preferences SET value = ? WHERE local_id = ?',
        value,
        toLocalId(id),
      );
    }
    for (const prefId of plan.revive) {
      await db.runAsync(
        'UPDATE recipient_preferences SET deleted_at = NULL, is_active = 1 WHERE local_id = ?',
        toLocalId(prefId),
      );
    }
    for (const prefId of plan.remove) {
      await db.runAsync(
        "UPDATE recipient_preferences SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE local_id = ?",
        toLocalId(prefId),
      );
    }
    for (const item of plan.insert) {
      await db.runAsync(
        "INSERT INTO recipient_preferences (recipient_id, category, value, polarity) VALUES (?, 'general', ?, ?)",
        localId,
        item.value,
        item.polarity,
      );
    }
  });
}

/** Số sự kiện và quà còn hiệu lực gắn với người nhận (chỉ đọc). */
async function readDeleteImpact(db: ProfileDb, id: string): Promise<DeleteImpact> {
  const result = await db.getFirstAsync<DeleteImpact>(
    `
    SELECT (SELECT count(*) FROM (
      SELECT er.event_id FROM event_recipients er JOIN events e ON e.local_id = er.event_id
      WHERE er.recipient_id = ? AND e.deleted_at IS NULL
      UNION SELECT event_id FROM event_occurrences WHERE anchor_recipient_id = ? AND deleted_at IS NULL
    )) AS eventCount, (SELECT count(*) FROM gifts WHERE recipient_id = ? AND deleted_at IS NULL) AS giftCount`,
    id,
    id,
    id,
  );
  if (!result) throw new Error('Không thể kiểm tra liên kết của người nhận.');
  return result;
}

export async function getDeleteImpact(profile: LocalProfile, id: string): Promise<DeleteImpact> {
  return withProfileDb(profile, (db) => readDeleteImpact(db, toLocalId(id)));
}

export async function deleteRecipient(profile: LocalProfile, id: string): Promise<void> {
  await runInTransaction(profile, async (db) => {
    const impact = await readDeleteImpact(db, toLocalId(id));
    if (impact.eventCount > 0 || impact.giftCount > 0) throw new RecipientInUseError(impact);
    await db.runAsync(
      "UPDATE recipients SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE local_id = ? AND deleted_at IS NULL",
      toLocalId(id),
    );
  });
}
