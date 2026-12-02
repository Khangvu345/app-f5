import { getBudgetSummary } from '@/services/storage/budget-read';
import type { LocalProfile } from '@/types/local-storage';

export interface AnnualBudget {
  amount: number | null;
  spent: number;
}

/** Adapter VND cho các lời gọi cũ; màn hình dùng trực tiếp kết quả _x100. */
export async function getAnnualBudget(profile: LocalProfile, year: number): Promise<AnnualBudget> {
  const summary = await getBudgetSummary({
    profile,
    scope: { type: 'ANNUAL', scopeYear: year },
    currency: 'VND',
  });
  return {
    amount: summary.budgetAmountX100 === null ? null : Number(summary.budgetAmountX100) / 100,
    spent: Number(summary.actualSpendX100) / 100,
  };
}
