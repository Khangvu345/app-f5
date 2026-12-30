import type { LocalProfile } from './local-storage';

// Hợp đồng chung cho Issue #16 (ngân sách và cảnh báo thực chi).
// Mọi ID 64 bit và mọi số tiền _x100 qua biên TypeScript đều là chuỗi thập
// phân, không dùng number, để không mất chữ số khi ID lớn hơn 2^53 - 1.
// Tiền lưu dạng nguyên _x100: số tiền hiển thị nhân 100.

// Phạm vi của một ngân sách: một năm, hoặc một lần diễn ra của #12.
export type BudgetScope =
  { type: 'ANNUAL'; scopeYear: number } | { type: 'EVENT'; occurrenceId: string };

export const DEFAULT_BUDGET_ALERT_THRESHOLD_PERCENT = 80;

// Dùng ngưỡng đã tính trong getBudgetSummary. Bằng ngân sách vẫn chỉ là chạm ngưỡng.
export function budgetLevel(summary: BudgetSummary) {
  const { budgetAmountX100, actualSpendX100 } = summary;
  if (budgetAmountX100 === null || summary.alert === null) return 0;
  if (BigInt(actualSpendX100) > BigInt(budgetAmountX100)) return 2;
  return summary.alert ? 1 : 0;
}

// Đầu vào của saveBudget (Agent 1 sở hữu).
export interface SaveBudgetInput {
  profile: LocalProfile;
  scope: BudgetScope;
  amountX100: string;
  currency: string;
  alertThresholdPercent?: number;
}

// Kết quả của saveBudget: bản ghi ngân sách sau khi lưu.
export interface SaveBudgetResult {
  budgetId: string;
  scope: BudgetScope;
  amountX100: string;
  currency: string;
  alertThresholdPercent: number;
}

// Đầu vào của getBudgetSummary (Agent 2 sở hữu).
export interface GetBudgetSummaryInput {
  profile: LocalProfile;
  scope: BudgetScope;
  currency: string;
}

// Kết quả của getBudgetSummary. Khi chưa đặt ngân sách cho phạm vi và đồng
// tiền đang xem thì budgetAmountX100, alertThresholdPercent, percent và alert
// đều là null, nhưng actualSpendX100 vẫn trả tổng thực chi.
export interface BudgetSummary {
  scope: BudgetScope;
  currency: string;
  budgetAmountX100: string | null;
  actualSpendX100: string;
  alertThresholdPercent: number | null;
  percent: number | null;
  alert: boolean | null;
}

// Mã lỗi dùng chung cho saveBudget và getBudgetSummary.
export type BudgetErrorCode =
  | 'LOGIN_REQUIRED'
  | 'INVALID_AMOUNT'
  | 'INVALID_CURRENCY'
  | 'INVALID_THRESHOLD'
  | 'OCCURRENCE_NOT_FOUND'
  | 'PROFILE_MISMATCH';

export class BudgetError extends Error {
  readonly code: BudgetErrorCode;

  constructor(code: BudgetErrorCode, message: string) {
    super(message);
    this.name = 'BudgetError';
    this.code = code;
  }
}

// Quyết định cảnh báo bằng phép toán số nguyên đủ độ chính xác, TRƯỚC khi
// làm tròn số hiển thị: thực chi × 100 >= ngân sách × ngưỡng.
// Nhận chuỗi thập phân đã kiểm tra hợp lệ, không nhận number.
export function shouldAlert(
  actualSpendX100: string,
  budgetAmountX100: string,
  alertThresholdPercent: number,
): boolean {
  return BigInt(actualSpendX100) * 100n >= BigInt(budgetAmountX100) * BigInt(alertThresholdPercent);
}

// Phần trăm chỉ để hiển thị, cắt bỏ phần lẻ sau chữ số thập phân thứ nhất
// (không làm tròn lên). Nhờ đó số hiển thị không bao giờ chạm ngưỡng trước
// khi cảnh báo bật: chi 399.999 trên ngân sách 500.000 hiển thị 79.9% và
// chưa cảnh báo, đúng 400.000 mới hiển thị 80% và bắt đầu cảnh báo.
// Nhận chuỗi thập phân đã kiểm tra hợp lệ, không nhận number.
export function computeDisplayPercent(actualSpendX100: string, budgetAmountX100: string): number {
  const actual = BigInt(actualSpendX100);
  const budget = BigInt(budgetAmountX100);
  if (budget <= 0n) throw new BudgetError('INVALID_AMOUNT', 'Ngân sách phải lớn hơn 0');
  // Phần trăm × 10, làm tròn xuống: (thực chi × 1000) / ngân sách.
  const tenths = (actual * 1000n) / budget;
  return Number(tenths) / 10;
}
