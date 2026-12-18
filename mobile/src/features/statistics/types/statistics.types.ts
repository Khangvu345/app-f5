import type { OccurrenceItem } from '@/features/events/types/events.types';
import type { Relationship } from '@/features/recipients/types/recipients.types';

export interface MonthlySpend {
  month: number;
  amountX100: string;
}

export interface RelationshipSpend {
  relationship: Relationship | null;
  amountX100: string;
}

export interface StatisticsData {
  year: number;
  budgetAmountX100: string | null;
  actualSpendX100: string;
  forecastSpendX100: string;
  monthly: MonthlySpend[];
  relationships: RelationshipSpend[];
  unpreparedEvents: OccurrenceItem[];
}
