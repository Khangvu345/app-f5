import { assertActiveBudgetProfile } from '@/services/storage/budget-access';
import { getBudgetSummary } from '@/services/storage/budget-read';
import type { BudgetSummary } from '@/types/budget';
import type { LocalProfile } from '@/types/local-storage';

export interface AnnualBudget extends Partial<
  Pick<BudgetSummary, 'budgetAmountX100' | 'actualSpendX100' | 'percent' | 'alert'>
> {
  /** Ngân sách năm (VND), null nếu chưa đặt. */
  amount: number | null;
  /** Đã chi thực tế trong năm (VND). */
  spent: number;
}

/** Đọc ngân sách năm và số đã chi (VND) cho Trang chủ. */
export async function getAnnualBudget(profile: LocalProfile, year: number): Promise<AnnualBudget> {
  const summary = await getBudgetSummary({
    profile,
    scope: { type: 'ANNUAL', scopeYear: year },
    currency: 'VND',
  });
  assertActiveBudgetProfile(profile);
  return {
    amount: summary.budgetAmountX100 === null ? null : Number(summary.budgetAmountX100) / 100,
    spent: Number(summary.actualSpendX100) / 100,
    budgetAmountX100: summary.budgetAmountX100,
    actualSpendX100: summary.actualSpendX100,
    percent: summary.percent,
    alert: summary.alert,
  };
}
