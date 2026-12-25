import { sendBudgetAlert } from '@/features/notifications/api/budget-notification';
import { budgetLevel, type BudgetScope, type BudgetSummary } from '@/types/budget';
import type { LocalProfile } from '@/types/local-storage';

import { assertActiveBudgetProfile } from './budget-access';
import { getBudgetSummary } from './budget-read';
import { withActiveProfile } from './local-storage';
import { readProfileSettings } from './profile-export';

interface Change {
  giftId?: string;
  occurrenceId?: string | null;
  date?: string;
  currency?: string;
}

// Lấy cả phạm vi cũ khi sửa năm, dịp, tiền tệ hoặc trả lại quà.
async function snapshot(profile: LocalProfile, change: Change) {
  assertActiveBudgetProfile(profile);
  const scopes = new Map<string, { scope: BudgetScope; currency: string }>();
  function include(date: string, occurrenceId: string | null, currency: string) {
    const scopeYear = Number(date.slice(0, 4));
    scopes.set(`budgetAlert:year:${scopeYear}:${currency}`, {
      scope: { type: 'ANNUAL', scopeYear },
      currency,
    });
    if (occurrenceId) {
      scopes.set(`budgetAlert:event:${occurrenceId}:${currency}`, {
        scope: { type: 'EVENT', occurrenceId },
        currency,
      });
    }
  }
  let occurrence = change.occurrenceId;
  const giftId = change.giftId;
  if (giftId) {
    const rows = await withActiveProfile(profile, (db) =>
      db.getAllAsync<{
        giftOccurrence: string | null;
        occurrence: string | null;
        date: string | null;
        currency: string;
      }>(
        `SELECT DISTINCT CAST(g.occurrence_id AS TEXT) AS giftOccurrence,
        CAST(e.occurrence_id AS TEXT) AS occurrence, substr(e.occurred_at,1,4) AS date, e.currency
        FROM profile.gifts g LEFT JOIN profile.expenses e ON e.gift_id=g.local_id AND e.deleted_at IS NULL
        WHERE g.local_id=?`,
        giftId,
      ),
    );
    occurrence = rows[0]?.giftOccurrence ?? occurrence;
    for (const row of rows) if (row.date) include(row.date, row.occurrence, row.currency);
  }
  if (change.date) {
    include(change.date, occurrence ?? null, change.currency?.trim().toUpperCase() ?? 'VND');
  }
  const before = new Map<string, BudgetSummary>();
  for (const [key, input] of scopes) {
    const summary = await getBudgetSummary({ profile, ...input });
    if (summary.budgetAmountX100 !== null) before.set(key, summary);
  }
  return before;
}

async function reconcile(profile: LocalProfile, key: string, before: BudgetSummary) {
  const { scope, currency } = before;
  const current = await getBudgetSummary({ profile, scope, currency });
  if (before.actualSpendX100 === current.actualSpendX100) return;
  const level = budgetLevel(current);
  const state = JSON.stringify([
    current.budgetAmountX100,
    current.alertThresholdPercent,
    current.actualSpendX100,
    level,
  ]);
  // Chốt trạng thái kể cả khi tắt thông báo. Không phát bù khi mở lại ứng dụng.
  const settings = await withActiveProfile(profile, async (db) => {
    const claim = await db.runAsync(
      `INSERT INTO profile.app_settings_local(key,value) VALUES(?,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE value IS NOT excluded.value`,
      key,
      state,
    );
    if (
      !claim.changes ||
      level <= budgetLevel(before) ||
      BigInt(current.actualSpendX100) <= BigInt(before.actualSpendX100)
    ) {
      return null;
    }
    return readProfileSettings(db);
  });
  if (!settings?.remindersEnabled) return;
  await sendBudgetAlert(profile, current, settings.notificationPrivacy);
}

// Tuần tự hóa theo hồ sơ để hai lần ghi đồng thời không phát trùng.
const queues = new Map<string, Promise<void>>();
export async function withBudgetAlerts<T>(
  profile: LocalProfile,
  change: Change,
  write: () => Promise<T>,
): Promise<T> {
  if (!profile.serverUserId) return write();
  const previous = queues.get(profile.dbName) ?? Promise.resolve();
  const result = previous.then(async () => {
    const before = await snapshot(profile, change).catch(() => null);
    const saved = await write();
    // Khoản chi đã commit. Lỗi quyền, SQLite phụ hoặc Expo không được báo lưu thất bại.
    if (before) {
      for (const [key, summary] of before) {
        await reconcile(profile, key, summary).catch(() => undefined);
      }
    }
    return saved;
  });
  const done = result.then(
    () => undefined,
    () => undefined,
  );
  queues.set(profile.dbName, done);
  try {
    return await result;
  } finally {
    if (queues.get(profile.dbName) === done) queues.delete(profile.dbName);
  }
}
