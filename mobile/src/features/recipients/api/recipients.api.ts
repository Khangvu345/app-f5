import {
  newOperationId,
  queryAll,
  queryFirst,
  runInTransaction,
  toLocalId,
  withProfileDb,
  type ProfileDb,
} from '@/services/storage/local-db';
import { guardedCreate } from '@/services/storage/local-storage';
import type { LocalProfile } from '@/types/local-storage';

import type {
  AgeGroup,
  CreateOutcome,
  DeleteImpact,
  Gender,
  GiftIdea,
  GivenGift,
  RecipientDetail,
  RecipientFormValues,
  RecipientListItem,
  RecipientSummary,
  Relationship,
} from '../types/recipients.types';
import { planPreferenceSync } from '../utils/preferenceSync';
import {
  ageFromBirth,
  pickNextOccasion,
  todayIso,
  type UpcomingOccurrence,
} from '../utils/recipientDates';
import {
  buildCreateStatements,
  hasChangedKnownBirth,
  normalizeTags,
  parseBirth,
  PREFERENCE_CATEGORY,
  sameBirth,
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
  gender: Gender | null;
  age_group: AgeGroup | null;
  birth_year: number | null;
  notes: string | null;
}

interface PreferenceRow {
  id: string;
  category: string;
  value: string;
  polarity: string;
  is_live: number;
}

interface OccupationRow {
  id: string;
  value: string;
}

const PREFERENCES_SQL = `SELECT CAST(local_id AS TEXT) AS id, category, value, polarity,
            CASE WHEN deleted_at IS NULL AND is_active = 1 THEN 1 ELSE 0 END AS is_live
     FROM recipient_preferences WHERE recipient_id = ? ORDER BY local_id`;
const OCCUPATIONS_SQL = `SELECT CAST(local_id AS TEXT) AS id, value
     FROM recipient_occupations WHERE recipient_id = ? ORDER BY local_id`;

export async function getRecipientDetail(
  profile: LocalProfile,
  id: string,
): Promise<RecipientDetail | null> {
  const row = await queryFirst<DetailRow>(
    profile,
    `SELECT ${RECIPIENT_COLUMNS}, gender, age_group, birth_year, notes FROM recipients
     WHERE local_id = ? AND deleted_at IS NULL`,
    [toLocalId(id)],
  );
  if (!row) return null;
  const today = todayIso();
  const [preferences, occupations, occurrences] = await Promise.all([
    queryAll<PreferenceRow>(profile, PREFERENCES_SQL, [row.id]),
    queryAll<OccupationRow>(profile, OCCUPATIONS_SQL, [row.id]),
    queryAll<OccurrenceRow>(profile, UPCOMING_OCCURRENCES_SQL, [today]),
  ]);
  const own = firstOccurrenceByRecipient(occurrences).get(row.id) ?? null;
  const live = preferences.filter((item) => item.is_live === 1);
  return {
    id: row.id,
    name: row.name,
    relationship: row.relationship,
    gender: row.gender,
    ageGroup: row.age_group,
    age: ageFromBirth(row.birth_day, row.birth_month, row.birth_year, today),
    birthDay: row.birth_day,
    birthMonth: row.birth_month,
    birthYear: row.birth_year,
    notes: row.notes,
    likes: normalizeTags(live.filter((item) => item.polarity === 'LIKE').map((item) => item.value)),
    avoids: normalizeTags(
      live.filter((item) => item.polarity === 'AVOID').map((item) => item.value),
    ),
    preferences: live.map(({ category, value, polarity }) => ({ category, value, polarity })),
    occupations: occupations.map(({ value }) => value),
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
  assertValidForm(values);
  const result = await guardedCreate({
    profile,
    kind: 'recipient',
    operationId,
    statements: buildCreateStatements(values),
  });
  return result === 'limit-reached' ? 'limit-reached' : 'created';
}

function assertValidForm(values: RecipientFormValues, originalBirth?: BirthParts): void {
  const errors = validateForm(values, originalBirth);
  const message = errors.name ?? errors.birth ?? errors.notes;
  if (message) throw new Error(message);
}

export class RecipientBirthConfirmationError extends Error {
  constructor() {
    super('Ngày sinh đã thay đổi. Hãy mở lại hồ sơ và xác nhận ngày sinh trước khi lưu.');
    this.name = 'RecipientBirthConfirmationError';
  }
}

async function syncOccupations(db: ProfileDb, recipientId: string, occupations: string[]) {
  const desired = new Map(normalizeTags(occupations).map((value) => [value.toLowerCase(), value]));
  const existing = await db.getAllAsync<OccupationRow>(OCCUPATIONS_SQL, recipientId);
  for (const row of existing) {
    const key = row.value.trim().toLowerCase();
    const value = desired.get(key);
    if (value === undefined) {
      await db.runAsync('DELETE FROM recipient_occupations WHERE local_id = ?', toLocalId(row.id));
    } else if (value !== row.value) {
      await db.runAsync(
        'UPDATE recipient_occupations SET value = ? WHERE local_id = ?',
        value,
        toLocalId(row.id),
      );
    }
    desired.delete(key);
  }
  for (const value of desired.values()) {
    await db.runAsync(
      'INSERT INTO recipient_occupations (recipient_id, value) VALUES (?, ?)',
      recipientId,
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
    const current = await db.getFirstAsync<BirthParts & { gender: Gender | null }>(
      `SELECT birth_day AS day, birth_month AS month, birth_year AS year, gender
       FROM recipients WHERE local_id = ? AND deleted_at IS NULL`,
      localId,
    );
    if (!current) throw new Error('Không tìm thấy hồ sơ người nhận này.');
    assertValidForm(values, current);
    if (
      hasChangedKnownBirth(current, parts) &&
      (!confirmedBirth || !sameBirth(current, confirmedBirth))
    ) {
      throw new RecipientBirthConfirmationError();
    }
    // `local_rev` và `updated_at` do trigger `recipients_content_changed` cập nhật.
    await db.runAsync(
      `UPDATE recipients SET name = ?, relationship = ?, gender = ?, age_group = ?, birth_day = ?,
         birth_month = ?, birth_year = ?, notes = ? WHERE local_id = ? AND deleted_at IS NULL`,
      values.name.trim(),
      values.relationship,
      values.gender === undefined ? current.gender : values.gender,
      values.ageGroup,
      parts.day,
      parts.month,
      parts.year,
      notes ? notes : null,
      localId,
    );
    const rows = await db.getAllAsync<PreferenceRow>(PREFERENCES_SQL, localId);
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
    for (const item of plan.rename) {
      await db.runAsync(
        'UPDATE recipient_preferences SET value = ? WHERE local_id = ?',
        item.value,
        toLocalId(item.id),
      );
    }
    for (const item of plan.insert) {
      await db.runAsync(
        'INSERT INTO recipient_preferences (recipient_id, category, value, polarity) VALUES (?, ?, ?, ?)',
        localId,
        PREFERENCE_CATEGORY,
        item.value,
        item.polarity,
      );
    }
    if (values.occupations !== undefined) await syncOccupations(db, localId, values.occupations);
  });
}

async function readDeleteImpact(db: ProfileDb, localId: string): Promise<DeleteImpact> {
  const events = await db.getFirstAsync<{ count: number }>(
    `SELECT count(*) AS count FROM (
       SELECT er.event_id FROM event_recipients er
       JOIN events e ON e.local_id = er.event_id AND e.deleted_at IS NULL
       WHERE er.recipient_id = ?1
       UNION
       SELECT o.event_id FROM event_occurrences o
       WHERE o.anchor_recipient_id = ?1 AND o.deleted_at IS NULL
     )`,
    localId,
  );
  const gifts = await db.getFirstAsync<{ count: number }>(
    'SELECT count(*) AS count FROM gifts WHERE recipient_id = ? AND deleted_at IS NULL',
    localId,
  );
  return { eventCount: events?.count ?? 0, giftCount: gifts?.count ?? 0 };
}

/** Số sự kiện và quà còn hiệu lực gắn với người nhận (chỉ đọc). */
export async function getDeleteImpact(profile: LocalProfile, id: string): Promise<DeleteImpact> {
  return withProfileDb(profile, (db) => readDeleteImpact(db, toLocalId(id)));
}

/** Xóa mềm. Ném `RecipientInUseError` nếu còn sự kiện/quà để không vi phạm ràng buộc. */
export async function deleteRecipient(profile: LocalProfile, id: string): Promise<void> {
  const localId = toLocalId(id);
  await runInTransaction(profile, async (db) => {
    const impact = await readDeleteImpact(db, localId);
    if (impact.eventCount > 0 || impact.giftCount > 0) throw new RecipientInUseError(impact);
    await db.runAsync(
      "UPDATE recipients SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE local_id = ? AND deleted_at IS NULL",
      localId,
    );
  });
}
