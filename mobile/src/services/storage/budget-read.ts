import * as SQLite from 'expo-sqlite';

import type { BudgetScope, BudgetSummary, GetBudgetSummaryInput } from '@/types/budget';
import { BudgetError, computeDisplayPercent, shouldAlert } from '@/types/budget';

import { assertActiveBudgetProfile } from './budget-access';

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
    // SQLite SUM may overflow even when each individual expense is a valid INTEGER.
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

async function readProfileSummary(input: GetBudgetSummaryInput): Promise<BudgetSummary> {
  const { profile, scope } = input;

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

      // Với ngân sách dịp, lần diễn ra phải tồn tại trong đúng hồ sơ này.
      if (scope.type === 'EVENT') {
        const found = await db.getFirstAsync<{ found: number }>(
          'SELECT 1 AS found FROM event_occurrences WHERE local_id = ? AND deleted_at IS NULL',
          scope.occurrenceId,
        );
        if (found === null) {
          throw new BudgetError('OCCURRENCE_NOT_FOUND', 'Lần diễn ra không tồn tại trong hồ sơ');
        }
      }

      // Ngân sách của đúng phạm vi và đúng đồng tiền đang xem. Ngân sách đã
      // xóa mềm coi như chưa đặt. CAST AS TEXT để giữ đủ chữ số của _x100.
      const budget = await db.getFirstAsync<{
        amount_x100: string;
        alert_threshold_percent: number;
        currency: string;
      }>(
        scope.type === 'ANNUAL'
          ? `SELECT CAST(amount_x100 AS TEXT) AS amount_x100, alert_threshold_percent, currency
             FROM budgets
             WHERE scope_type = 'ANNUAL' AND scope_year = ? AND deleted_at IS NULL`
          : `SELECT CAST(amount_x100 AS TEXT) AS amount_x100, alert_threshold_percent, currency
             FROM budgets
             WHERE scope_type = 'EVENT' AND occurrence_id = ? AND deleted_at IS NULL`,
        scope.type === 'ANNUAL' ? scope.scopeYear : scope.occurrenceId,
      );
      const currency = input.currency ?? budget?.currency ?? (await readDefaultCurrency(db, scope));

      // Tổng thực chi từ view của #14: khoản ngoài dịp vẫn tính vào tổng năm
      // theo occurred_at, khoản không hợp lệ đã bị view loại từ trước.
      const actualSpendX100 = await readActualSpend(db, scope, currency);
      await db.execAsync('COMMIT');

      // Chưa đặt ngân sách cho phạm vi và đồng tiền đang xem: vẫn trả tổng,
      // các trường ngân sách, phần trăm và cảnh báo là null.
      if (budget === null || budget.currency !== currency) {
        return {
          scope,
          currency,
          budgetAmountX100: null,
          actualSpendX100,
          alertThresholdPercent: null,
          percent: null,
          alert: null,
        };
      }

      // Quyết định cảnh báo bằng BigInt TRƯỚC khi tính phần trăm hiển thị.
      const isAlert = shouldAlert(
        actualSpendX100,
        budget.amount_x100,
        budget.alert_threshold_percent,
      );
      const percent = computeDisplayPercent(actualSpendX100, budget.amount_x100);
      return {
        scope,
        currency,
        budgetAmountX100: budget.amount_x100,
        actualSpendX100,
        alertThresholdPercent: budget.alert_threshold_percent,
        percent,
        alert: isAlert,
      };
    } catch (error) {
      await db.execAsync('ROLLBACK').catch(() => undefined);
      throw error;
    }
  } finally {
    await db.closeAsync();
  }
}

async function readDefaultCurrency(db: SQLite.SQLiteDatabase, scope: BudgetScope): Promise<string> {
  const row = await db.getFirstAsync<{ currency: string }>(
    scope.type === 'ANNUAL'
      ? `SELECT currency FROM v_actual_expenses WHERE CAST(substr(occurred_at, 1, 4) AS INTEGER) = ?
         ORDER BY currency <> 'VND', currency LIMIT 1`
      : `SELECT currency FROM v_actual_expenses WHERE occurrence_id = ?
         ORDER BY currency <> 'VND', currency LIMIT 1`,
    scope.type === 'ANNUAL' ? scope.scopeYear : scope.occurrenceId,
  );
  return row?.currency ?? 'VND';
}
