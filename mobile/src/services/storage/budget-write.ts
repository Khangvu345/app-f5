import * as SQLite from 'expo-sqlite';

import {
  BudgetError,
  DEFAULT_BUDGET_ALERT_THRESHOLD_PERCENT,
  type SaveBudgetInput,
  type SaveBudgetResult,
} from '@/types/budget';

import { assertActiveBudgetProfile } from './budget-access';

// Số tiền _x100 lớn nhất cho phép theo CHECK của bảng budgets.
const MAX_AMOUNT_X100 = 999999999999999999n;

// Tên file hồ sơ do #10 bàn giao: giftmate-profile-<id>.db.
const PROFILE_FILE = /^giftmate-profile-([1-9][0-9]*)\.db$/;

// Một dòng budgets đọc lại từ SQLite: ID và tiền đều là chuỗi thập phân để
// không mất chữ số khi ID lớn hơn 2^53 - 1.
interface BudgetRow {
  local_id: string;
  amount_x100: string;
  currency: string;
  alert_threshold_percent: number;
  deleted_at: string | null;
}

// Kiểm tra số tiền _x100: chuỗi thập phân, nguyên dương, trong giới hạn schema.
function parseAmountX100(value: string): bigint {
  if (!/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new BudgetError('INVALID_AMOUNT', 'Số tiền phải là số nguyên dương dạng chuỗi thập phân');
  }
  const amount = BigInt(value);
  if (amount < 1n || amount > MAX_AMOUNT_X100) {
    throw new BudgetError('INVALID_AMOUNT', 'Số tiền phải từ 1 đến 999999999999999999 (_x100)');
  }
  return amount;
}

// Kiểm tra mã tiền tệ: đúng 3 chữ cái in hoa (CHECK của bảng budgets).
function checkCurrency(currency: string): void {
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new BudgetError('INVALID_CURRENCY', 'Mã tiền tệ phải gồm 3 chữ cái in hoa');
  }
}

// Kiểm tra ngưỡng cảnh báo 1–100 theo schema.
function checkThreshold(threshold: number | undefined): void {
  if (
    threshold !== undefined &&
    (!Number.isInteger(threshold) || threshold < 1 || threshold > 100)
  ) {
    throw new BudgetError('INVALID_THRESHOLD', 'Ngưỡng cảnh báo phải là số nguyên từ 1 đến 100');
  }
}

// Kiểm tra năm ngân sách theo CHECK của bảng budgets (1–9999). Năm luôn lấy từ
// lịch trên máy nên lỗi này là lỗi lập trình, không có mã lỗi riêng trong hợp đồng.
function checkScopeYear(scopeYear: number): void {
  if (!Number.isInteger(scopeYear) || scopeYear < 1 || scopeYear > 9999) {
    throw new Error('Năm ngân sách phải là số nguyên từ 1 đến 9999');
  }
}

// Kiểm tra ID lần diễn ra: chuỗi thập phân của số nguyên 64 bit dương. ID sai
// định dạng không thể tồn tại trong hồ sơ nên tính là không tìm thấy dịp.
function checkOccurrenceId(value: string): void {
  if (
    !/^[1-9][0-9]*$/.test(value) ||
    value.length > 19 ||
    (value.length === 19 && value > '9223372036854775807')
  ) {
    throw new BudgetError('OCCURRENCE_NOT_FOUND', 'Không tìm thấy lần diễn ra trong hồ sơ này');
  }
}

// Lưu (tạo mới hoặc cập nhật) ngân sách năm hoặc ngân sách dịp trong file hồ sơ
// đang mở. Khách chưa đăng nhập nhận LOGIN_REQUIRED. Toàn bộ thao tác chạy
// trong một giao dịch BEGIN IMMEDIATE nên ghi lỗi thì giữ nguyên ngân sách cũ.
export async function saveBudget(input: SaveBudgetInput): Promise<SaveBudgetResult> {
  const { profile } = input;
  assertActiveBudgetProfile(profile);
  // Không mở file có tên ngoài quy ước của #10 để tránh tạo file lạ.
  if (!PROFILE_FILE.test(profile.dbName)) {
    throw new BudgetError('PROFILE_MISMATCH', 'Hồ sơ không hợp lệ');
  }
  // Kiểm tra đầu vào trước khi chạm vào file hồ sơ.
  const amount = parseAmountX100(input.amountX100);
  checkCurrency(input.currency);
  checkThreshold(input.alertThresholdPercent);
  if (input.scope.type === 'ANNUAL') {
    checkScopeYear(input.scope.scopeYear);
  } else {
    checkOccurrenceId(input.scope.occurrenceId);
  }

  const db = await SQLite.openDatabaseAsync(profile.dbName, { useNewConnection: true });
  try {
    await db.execAsync('PRAGMA busy_timeout=10000; PRAGMA foreign_keys=ON;');
    const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if (
      version?.user_version !== 2 &&
      version?.user_version !== 3 &&
      version?.user_version !== 4 &&
      version?.user_version !== 5
    ) {
      throw new BudgetError('PROFILE_MISMATCH', 'Hồ sơ chưa được khởi tạo đúng phiên bản');
    }
    await db.execAsync('BEGIN IMMEDIATE');
    try {
      // Đối chiếu tài khoản sở hữu file trước khi ghi.
      const owner = await db.getFirstAsync<{ server_user_id: string | null }>(
        'SELECT server_user_id FROM local_profile WHERE slot = 1',
      );
      if (!owner || owner.server_user_id !== profile.serverUserId) {
        throw new BudgetError('PROFILE_MISMATCH', 'Hồ sơ không thuộc tài khoản đang mở');
      }
      const scope = input.scope;
      if (scope.type === 'EVENT') {
        const occurrence = await db.getFirstAsync<{ found: number }>(
          'SELECT 1 AS found FROM event_occurrences WHERE local_id = ? AND deleted_at IS NULL',
          scope.occurrenceId,
        );
        if (!occurrence) {
          throw new BudgetError(
            'OCCURRENCE_NOT_FOUND',
            'Không tìm thấy lần diễn ra trong hồ sơ này',
          );
        }
      }
      const selectExisting =
        scope.type === 'ANNUAL'
          ? `SELECT CAST(local_id AS TEXT) AS local_id, CAST(amount_x100 AS TEXT) AS amount_x100,
              currency, alert_threshold_percent, deleted_at
             FROM budgets WHERE scope_type = 'ANNUAL' AND scope_year = ?`
          : `SELECT CAST(local_id AS TEXT) AS local_id, CAST(amount_x100 AS TEXT) AS amount_x100,
              currency, alert_threshold_percent, deleted_at
             FROM budgets WHERE scope_type = 'EVENT' AND occurrence_id = ?`;
      const scopeKey = scope.type === 'ANNUAL' ? scope.scopeYear : scope.occurrenceId;
      const existing = await db.getFirstAsync<BudgetRow>(selectExisting, scopeKey);
      // Sửa số tiền mà không đổi ngưỡng thì giữ ngưỡng cũ; tạo mới dùng 80.
      const threshold =
        input.alertThresholdPercent ??
        existing?.alert_threshold_percent ??
        DEFAULT_BUDGET_ALERT_THRESHOLD_PERCENT;
      if (existing) {
        // Cập nhật đúng một bản ghi của phạm vi, kể cả khi đổi đồng tiền;
        // bản ghi đã xóa mềm được khôi phục thay vì tạo mới. Trigger
        // budgets_content_changed tự tăng local_rev.
        await db.runAsync(
          `UPDATE budgets SET amount_x100 = ?, currency = ?, alert_threshold_percent = ?,
             deleted_at = NULL WHERE local_id = ?`,
          amount.toString(),
          input.currency,
          threshold,
          existing.local_id,
        );
      } else {
        await db.runAsync(
          `INSERT INTO budgets (scope_type, scope_year, occurrence_id, amount_x100, currency,
             alert_threshold_percent) VALUES (?, ?, ?, ?, ?, ?)`,
          scope.type,
          scope.type === 'ANNUAL' ? scope.scopeYear : null,
          scope.type === 'EVENT' ? scope.occurrenceId : null,
          amount.toString(),
          input.currency,
          threshold,
        );
      }
      const saved = await db.getFirstAsync<BudgetRow>(selectExisting, scopeKey);
      if (!saved || saved.deleted_at !== null) {
        throw new Error('Không đọc lại được ngân sách vừa lưu');
      }
      assertActiveBudgetProfile(profile);
      await db.execAsync('COMMIT');
      return {
        budgetId: saved.local_id,
        scope: input.scope,
        amountX100: saved.amount_x100,
        currency: saved.currency,
        alertThresholdPercent: saved.alert_threshold_percent,
      };
    } catch (error) {
      await db.execAsync('ROLLBACK').catch(() => undefined);
      throw error;
    }
  } finally {
    await db.closeAsync();
  }
}
