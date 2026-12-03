import { assertActiveBudgetProfile } from '@/services/storage/budget-access';
import { getBudgetSummary } from '@/services/storage/budget-read';
import type { BudgetSummary } from '@/types/budget';
import type { LocalProfile } from '@/types/local-storage';

export type AnnualBudget = Pick<
  BudgetSummary,
  'budgetAmountX100' | 'actualSpendX100' | 'percent' | 'alert'
>;

/** Đọc ngân sách năm và số đã chi (VND) cho Trang chủ. */
export async function getAnnualBudget(profile: LocalProfile, year: number): Promise<AnnualBudget> {
  const summary = await getBudgetSummary({
    profile,
    scope: { type: 'ANNUAL', scopeYear: year },
    currency: 'VND',
  });
  assertActiveBudgetProfile(profile);
  return {
    budgetAmountX100: summary.budgetAmountX100,
    actualSpendX100: summary.actualSpendX100,
    percent: summary.percent,
    alert: summary.alert,
  };
}
