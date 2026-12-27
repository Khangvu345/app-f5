import * as SQLite from 'expo-sqlite';

import type { BudgetScope, BudgetSummary, GetBudgetSummaryInput } from '@/types/budget';
import {
  BudgetError,
  computeDisplayPercent,
  DEFAULT_BUDGET_ALERT_THRESHOLD_PERCENT,
  shouldAlert,
} from '@/types/budget';

import { assertActiveBudgetProfile } from './budget-access';

interface BudgetRow {
  amount_x100: string | null;
  alert_threshold_percent: number | null;
}

// Ngân sách mặc định của sự kiện lưu theo VND. Bản ghi riêng ghi đè cả số tiền và ngưỡng.
const OCCURRENCE_BUDGET_SQL = `
  SELECT CAST(COALESCE(b.amount_x100,
           CASE WHEN ? = 'VND' THEN e.default_budget_x100 END) AS TEXT) AS amount_x100,
         b.alert_threshold_percent
    FROM event_occurrences o
    JOIN events e ON e.local_id = o.event_id
    LEFT JOIN budgets b ON b.occurrence_id = o.local_id AND b.scope_type = 'EVENT'
      AND b.currency = ? AND b.deleted_at IS NULL
   WHERE o.local_id = ?`;

async function readActualSpend(
  db: SQLite.SQLiteDatabase,
  scope: BudgetScope,
  currency: string,
): Promise<string> {
  try {
    const spend = await db.getFirstAsync<{ actual_spend_x100: string }>(
      scope.type === 'ANNUAL'
        ? `SELECT CAST(actual_spend_x100 AS TEXT) AS actual_spend_x100
             FROM v_annual_spend WHERE scope_year = ? AND currency = ?`
        : `SELECT CAST(actual_spend_x100 AS TEXT) AS actual_spend_x100
             FROM v_occurrence_spend WHERE occurrence_id = ? AND currency = ?`,
      scope.type === 'ANNUAL' ? scope.scopeYear : scope.occurrenceId,
      currency,
    );
    return spend?.actual_spend_x100 ?? '0';
  } catch (error) {
    // Tổng SQLite có thể tràn ngay cả khi từng khoản chi là INTEGER hợp lệ.
    if (!(error instanceof Error) || !/integer overflow/i.test(error.message)) throw error;
  }
  const isAnnual = scope.type === 'ANNUAL';
  const filter = isAnnual ? 'CAST(substr(occurred_at, 1, 4) AS INTEGER)' : 'occurrence_id';
  const rows = db.getEachAsync<{ amount: string }>(
    `SELECT CAST(amount_x100 AS TEXT) AS amount FROM v_actual_expenses WHERE ${filter} = ? AND currency = ?`,
    isAnnual ? scope.scopeYear : scope.occurrenceId,
    currency,
  );
  let total = 0n;
  for await (const row of rows) total += BigInt(row.amount);
  return total.toString();
}

// Đọc ngân sách và tổng thực chi của một phạm vi trong cùng một giao dịch
// đọc, rồi tính trạng thái cảnh báo. Chỉ đọc, không ghi gì vào file hồ sơ.
// Mọi số tiền _x100 trả về là chuỗi thập phân, kể cả khi vượt 2^53 - 1.
export async function getBudgetSummary(input: GetBudgetSummaryInput): Promise<BudgetSummary> {
  assertActiveBudgetProfile(input.profile);
  const summary = await readProfileSummary(input);
  assertActiveBudgetProfile(input.profile);
  return summary;
}

async function readBudget(
  db: SQLite.SQLiteDatabase,
  scope: BudgetScope,
  currency: string,
): Promise<BudgetRow | null> {
  if (scope.type === 'ANNUAL') {
    return db.getFirstAsync<BudgetRow>(
      `SELECT CAST(amount_x100 AS TEXT) AS amount_x100, alert_threshold_percent
         FROM budgets
        WHERE scope_type = 'ANNUAL' AND scope_year = ? AND currency = ? AND deleted_at IS NULL`,
      scope.scopeYear,
      currency,
    );
  }
  const row = await db.getFirstAsync<BudgetRow>(
    OCCURRENCE_BUDGET_SQL,
    currency,
    currency,
    scope.occurrenceId,
  );
  if (!row) {
    throw new BudgetError('OCCURRENCE_NOT_FOUND', 'Lần diễn ra không tồn tại trong hồ sơ');
  }
  return row;
}

function buildSummary(
  scope: BudgetScope,
  currency: string,
  budget: BudgetRow | null,
  actualSpendX100: string,
): BudgetSummary {
  const budgetAmountX100 = budget?.amount_x100 ?? null;
  if (budgetAmountX100 === null) {
    return {
      scope,
      currency,
      budgetAmountX100,
      actualSpendX100,
      alertThresholdPercent: null,
      percent: null,
      alert: null,
    };
  }
  const threshold = budget?.alert_threshold_percent ?? DEFAULT_BUDGET_ALERT_THRESHOLD_PERCENT;
  // So ngưỡng bằng số nguyên trước khi tính phần trăm hiển thị.
  const isAlert = shouldAlert(actualSpendX100, budgetAmountX100, threshold);
  return {
    scope,
    currency,
    budgetAmountX100,
    actualSpendX100,
    alertThresholdPercent: threshold,
    percent: computeDisplayPercent(actualSpendX100, budgetAmountX100),
    alert: isAlert,
  };
}

async function readProfileSummary(input: GetBudgetSummaryInput): Promise<BudgetSummary> {
  const { profile, scope, currency } = input;
  const db = await SQLite.openDatabaseAsync(profile.dbName, { useNewConnection: true });
  try {
    await db.execAsync('PRAGMA busy_timeout=10000; PRAGMA foreign_keys=ON');
    await db.execAsync('BEGIN');
    try {
      // Kiểm tra tài khoản sở hữu file trước khi đọc.
      const owner = await db.getFirstAsync<{ server_user_id: string | null }>(
        'SELECT server_user_id FROM local_profile WHERE slot = 1',
      );
      if (owner === null || owner.server_user_id !== profile.serverUserId) {
        throw new BudgetError('PROFILE_MISMATCH', 'Hồ sơ không thuộc tài khoản đang mở');
      }

      const budget = await readBudget(db, scope, currency);
      const actualSpendX100 = await readActualSpend(db, scope, currency);
      await db.execAsync('COMMIT');
      return buildSummary(scope, currency, budget, actualSpendX100);
    } catch (error) {
      await db.execAsync('ROLLBACK').catch(() => undefined);
      throw error;
    }
  } finally {
    await db.closeAsync();
  }
}
