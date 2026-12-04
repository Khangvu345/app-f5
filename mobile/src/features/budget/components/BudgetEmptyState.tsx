import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { colors, fonts, fontSize, spacing } from '@/theme';

import { formatMoneyX100 } from '../ultils/format-budget';

interface Props {
  year: number;
  actualSpendX100: string;
  onCreateBudget?: () => void;
}

export function BudgetEmptyState({ year, actualSpendX100, onCreateBudget }: Props) {
  return (
    <Card style={styles.card}>
      <View style={styles.iconContainer}>
        <Text style={styles.icon}>₫</Text>
      </View>

      <Text style={styles.title}>Chưa có ngân sách năm {year}</Text>

      <Text style={styles.description}>
        Thiết lập ngân sách để theo dõi khoản chi và kiểm soát chi tiêu trong năm.
      </Text>

      <View style={styles.divider} />

      <Text style={styles.label}>Tổng chi thực tế</Text>
      <Text style={styles.amount}>{formatMoneyX100(actualSpendX100)}</Text>

      {onCreateBudget ? <Button title="Tạo ngân sách" onPress={onCreateBudget} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    gap: spacing.md,
    alignItems: 'center',
  },
  iconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    fontFamily: fonts.bold,
    fontSize: fontSize.xl,
    color: colors.primary,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: fontSize.lg,
    color: colors.text,
    textAlign: 'center',
  },
  description: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.textMuted,
    textAlign: 'center',
  },
  divider: {
    height: 1,
    width: '100%',
    backgroundColor: colors.borderSoft,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  amount: {
    fontFamily: fonts.bold,
    fontSize: fontSize.xl,
    color: colors.primary,
  },
});
