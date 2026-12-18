import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, fontSize, spacing } from '@/theme';

interface Props {
  percent: number;
  alertThresholdPercent: number;
  alert: boolean;
}

export function BudgetProgress({ percent, alertThresholdPercent, alert }: Props) {
  const progress = Math.min(Math.max(percent, 0), 100);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.label}>Mức sử dụng ngân sách</Text>
        <Text style={styles.percent}>{percent}%</Text>
      </View>

      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            {
              width: `${progress}%`,
              backgroundColor: alert ? colors.danger : colors.primary,
            },
          ]}
        />
      </View>

      <View style={styles.footer}>
        <Text style={styles.hint}>Đã sử dụng {percent}%</Text>
        <Text style={styles.hint}>Cảnh báo tại {alertThresholdPercent}%</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  percent: {
    fontFamily: fonts.bold,
    fontSize: fontSize.lg,
    color: colors.text,
  },
  track: {
    height: 10,
    borderRadius: 10,
    backgroundColor: colors.borderSoft,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 10,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  hint: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
});
