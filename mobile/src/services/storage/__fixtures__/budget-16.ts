// Fixture cho Issue #16: seed dữ liệu ngân sách và thực chi trên SQLite thật.
//
// Dùng khi #12 (lần diễn ra) và #14 (khoản chi) chưa ghép: lần diễn ra và
// khoản chi ở đây được seed trực tiếp bằng SQL thay vì qua hàm của #12/#14.
// Khi #12/#14 xong, thay phần seed khoản chi bằng luồng tạo khoản chi thật
// rồi đọc lại tổng qua getBudgetSummary; các ca kiểm tra giữ nguyên.
// Mọi ID 64 bit và số tiền _x100 đều là chuỗi thập phân, không dùng number.
import type { DatabaseSync } from 'node:sqlite';

// ID lần diễn ra mẫu, lớn hơn 2^53 - 1 để kiểm tra giữ đủ 64 bit.
export const RECIPIENT_ID = '9007199254740991';
export const EVENT_ID = '9007199254740992';
export const OCCURRENCE_A_ID = '9007199254740993';
export const OCCURRENCE_B_ID = '9007199254740994';

// Số tiền mẫu, đơn vị _x100 (số tiền hiển thị nhân 100).
export const AMOUNT_500_000_VND = '50000000';
export const AMOUNT_300_000_VND = '30000000';
export const AMOUNT_399_999_VND = '39999900';
export const AMOUNT_400_000_VND = '40000000';
export const AMOUNT_450_000_VND = '45000000';

// Seed dữ liệu nền cho một hồ sơ: một người nhận, một sự kiện và hai lần
// diễn ra của cùng sự kiện đó. Chạy trên file hồ sơ đã có schema v3.
export function seedBudget16Base(db: DatabaseSync): void {
  db.exec(`PRAGMA foreign_keys = ON; BEGIN;
    INSERT INTO recipients(local_id, name, relationship, birth_day, birth_month, birth_year)
      VALUES(${RECIPIENT_ID}, 'Linh', 'FRIEND', 20, 12, 2000);
    INSERT INTO events(local_id, anchor_recipient_id, title, event_type, original_day, original_month)
      VALUES(${EVENT_ID}, ${RECIPIENT_ID}, 'Sinh nhật Linh', 'BIRTHDAY', 20, 12);
    INSERT INTO event_recipients(event_id, recipient_id)
      VALUES(${EVENT_ID}, ${RECIPIENT_ID});
    INSERT INTO event_occurrences(local_id, event_id, anchor_recipient_id, local_date)
      VALUES(${OCCURRENCE_A_ID}, ${EVENT_ID}, ${RECIPIENT_ID}, '2026-12-20');
    INSERT INTO event_occurrences(local_id, event_id, anchor_recipient_id, local_date)
      VALUES(${OCCURRENCE_B_ID}, ${EVENT_ID}, ${RECIPIENT_ID}, '2027-01-10');
    INSERT INTO occurrence_recipients(occurrence_id, recipient_id)
      VALUES(${OCCURRENCE_A_ID}, ${RECIPIENT_ID});
    INSERT INTO occurrence_recipients(occurrence_id, recipient_id)
      VALUES(${OCCURRENCE_B_ID}, ${RECIPIENT_ID});
    COMMIT;`);
}

export interface SeedExpenseInput {
  localId: string;
  // null nghĩa là khoản chi ngoài dịp: tính vào tổng năm, không tính vào dịp.
  occurrenceId?: string | null;
  amountX100: string;
  currency?: string;
  occurredAt: string;
  expenseType?: string;
  // false nghĩa là khoản chi bị loại khỏi tổng thực chi (theo #14).
  counted?: boolean;
}

// Seed một khoản chi trực tiếp bằng SQL. Đây là chỗ đứng thay cho #14:
// #14 chưa ghép nên chưa có hàm tạo khoản chi thật để gọi.
export function addExpense(db: DatabaseSync, input: SeedExpenseInput): void {
  db.prepare(
    `INSERT INTO expenses(local_id, gift_id, occurrence_id, expense_type,
       amount_x100, currency, occurred_at, is_counted_in_actual_spend)
     VALUES(?, NULL, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.localId,
    input.occurrenceId ?? null,
    input.expenseType ?? 'GIFT',
    input.amountX100,
    input.currency ?? 'VND',
    input.occurredAt,
    input.counted === false ? 0 : 1,
  );
}

// Sửa số tiền của một khoản chi đã seed (đứng thay cho luồng sửa của #14).
export function updateExpenseAmount(db: DatabaseSync, localId: string, amountX100: string): void {
  db.prepare('UPDATE expenses SET amount_x100 = ? WHERE local_id = ?').run(amountX100, localId);
}

// Xóa mềm một khoản chi đã seed (đứng thay cho luồng bỏ khoản của #14).
export function softDeleteExpense(db: DatabaseSync, localId: string): void {
  db.prepare(
    "UPDATE expenses SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE local_id = ?",
  ).run(localId);
}

// Đếm số bản ghi ngân sách trong hồ sơ (dùng để kiểm tra upsert chỉ tạo một bản ghi).
export function countBudgets(db: DatabaseSync): number {
  const row = db.prepare('SELECT count(*) AS count FROM budgets').get() as { count: number };
  return row.count;
}
