import { listOccurrencesBetween } from '@/features/events/api/events.api';
import { getBudgetSummary } from '@/services/storage/budget-read';
import { queryAll } from '@/services/storage/local-db';
import type { LocalProfile } from '@/types/local-storage';

import type { MonthlySpend, RelationshipSpend, StatisticsData } from '../types/statistics.types';

interface MonthlyRow {
  month: number;
  amountX100: string;
}

interface RelationshipRow {
  relationship: RelationshipSpend['relationship'];
  amountX100: string;
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00`);
  value.setDate(value.getDate() + days);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export async function getStatistics(
  profile: LocalProfile,
  year: number,
  today: string,
): Promise<StatisticsData> {
  const budget = await getBudgetSummary({
    profile,
    scope: { type: 'ANNUAL', scopeYear: year },
    currency: 'VND',
  });

  const monthlyRows = await queryAll<MonthlyRow>(
    profile,
    `SELECT CAST(CAST(substr(occurred_at, 6, 2) AS INTEGER) AS INTEGER) AS month,
            CAST(SUM(amount_x100) AS TEXT) AS amountX100
       FROM v_actual_expenses
      WHERE substr(occurred_at, 1, 4) = ? AND currency = 'VND'
      GROUP BY substr(occurred_at, 6, 2)
      ORDER BY month`,
    [String(year)],
  );

  const monthlyMap = new Map(monthlyRows.map((row) => [row.month, row.amountX100]));

  const monthly: MonthlySpend[] = Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    amountX100: monthlyMap.get(index + 1) ?? '0',
  }));

  const relationshipRows = await queryAll<RelationshipRow>(
    profile,
    `SELECT
        CASE
          WHEN r.local_id IS NULL OR r.deleted_at IS NOT NULL THEN NULL
          ELSE r.relationship
        END AS relationship,
        CAST(SUM(x.amount_x100) AS TEXT) AS amountX100
       FROM v_actual_expenses x
       LEFT JOIN gifts g ON g.local_id = x.gift_id
       LEFT JOIN recipients r ON r.local_id = g.recipient_id
      WHERE substr(x.occurred_at, 1, 4) = ? AND x.currency = 'VND'
      GROUP BY
        CASE
          WHEN r.local_id IS NULL OR r.deleted_at IS NOT NULL THEN NULL
          ELSE r.relationship
        END
      ORDER BY SUM(x.amount_x100) DESC`,
    [String(year)],
  );

  const forecastRow = await queryAll<{ amountX100: string }>(
    profile,
    `SELECT CAST(COALESCE(SUM(g.estimated_amount_x100), 0) AS TEXT) AS amountX100
       FROM gifts g
       LEFT JOIN event_occurrences o ON o.local_id = g.occurrence_id
       LEFT JOIN events e ON e.local_id = o.event_id
      WHERE g.deleted_at IS NULL
        AND g.status IN ('IDEA', 'CONSIDERING', 'SELECTED')
        AND g.estimated_amount_x100 IS NOT NULL
        AND (
          g.occurrence_id IS NULL
          OR (
            o.local_id IS NOT NULL
            AND o.deleted_at IS NULL
            AND e.local_id IS NOT NULL
            AND e.deleted_at IS NULL
          )
        )
        AND (o.local_date IS NULL OR substr(o.local_date, 1, 4) = ?)`,
    [String(year)],
  );

  const occurrences = await listOccurrencesBetween(profile, today, addDays(today, 365));

  const unpreparedEvents = occurrences.filter((item) =>
    ['PLANNED', 'PREPARING', 'ACTIVE'].includes(item.status),
  );

  return {
    year,
    budgetAmountX100: budget.budgetAmountX100,
    actualSpendX100: budget.actualSpendX100,
    forecastSpendX100: forecastRow[0]?.amountX100 ?? '0',
    monthly,
    relationships: relationshipRows,
    unpreparedEvents,
  };
}
