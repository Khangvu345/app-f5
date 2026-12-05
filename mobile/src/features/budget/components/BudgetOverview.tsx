import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { colors, fonts, fontSize, spacing } from '@/theme';
import type { BudgetSummary } from '@/types/budget';

import { formatMoneyX100 } from '../ultils/format-budget';

import { BudgetEmptyState } from './BudgetEmptyState';
import { BudgetProgress } from './BudgetProgress';
import { BudgetStatus } from './BudgetStatus';

interface Props {
  summary: BudgetSummary;
  year: number;
  onCreateBudget?: () => void;
  onEditBudget?: () => void;
}

export function BudgetOverview({ summary, year, onCreateBudget, onEditBudget }: Props) {
  if (summary.budgetAmountX100 === null) {
    return (
      <BudgetEmptyState
        year={year}
        actualSpendX100={summary.actualSpendX100}
        onCreateBudget={onCreateBudget}
      />
    );
  }

  const remaining = (BigInt(summary.budgetAmountX100) - BigInt(summary.actualSpendX100)).toString();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Ngân sách năm {year}</Text>

      <Card style={styles.card}>
        <Text style={styles.label}>Tổng ngân sách</Text>
        <Text style={styles.total}>{formatMoneyX100(summary.budgetAmountX100)}</Text>

        <View style={styles.divider} />

        <View style={styles.row}>
          <Text style={styles.label}>Đã chi thực tế</Text>
          <Text style={styles.value}>{formatMoneyX100(summary.actualSpendX100)}</Text>
        </View>

        <BudgetProgress
          percent={summary.percent ?? 0}
          alertThresholdPercent={summary.alertThresholdPercent ?? 80}
          alert={summary.alert ?? false}
        />

        <View style={styles.remainingBox}>
          <Text style={styles.label}>Số tiền còn lại</Text>
          <Text style={[styles.remaining, BigInt(remaining) < 0n ? styles.negative : null]}>
            {formatMoneyX100(remaining)}
          </Text>
        </View>

        <BudgetStatus alert={summary.alert ?? false} />

        {onEditBudget ? (
          <Button title="Chỉnh sửa ngân sách" variant="secondary" onPress={onEditBudget} />
        ) : null}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  card: {
    padding: spacing.md,
    gap: spacing.md,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: fontSize.xl,
    color: colors.text,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  total: {
    fontFamily: fonts.bold,
    fontSize: fontSize.title,
    color: colors.primary,
  },
  value: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    color: colors.text,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderSoft,
  },
  remainingBox: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: 12,
    padding: spacing.md,
    gap: spacing.xs,
  },
  remaining: {
    fontFamily: fonts.bold,
    fontSize: fontSize.xl,
    color: colors.primary,
  },
  negative: {
    color: colors.danger,
  },
});
