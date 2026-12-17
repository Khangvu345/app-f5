import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, fontSize, spacing } from '@/theme';

interface Props {
  alert: boolean;
}

export function BudgetStatus({ alert }: Props) {
  return (
    <View style={[styles.container, alert ? styles.alert : styles.safe]}>
      <Text style={[styles.title, alert ? styles.alertText : styles.safeText]}>
        {alert ? 'Đã đạt ngưỡng cảnh báo' : 'Ngân sách đang an toàn'}
      </Text>

      <Text style={[styles.description, alert ? styles.alertText : styles.safeText]}>
        {alert
          ? 'Chi tiêu đã chạm hoặc vượt mức cảnh báo đã thiết lập.'
          : 'Chi tiêu hiện tại vẫn nằm trong giới hạn ngân sách.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.md,
    borderRadius: 12,
    gap: spacing.xs,
  },
  safe: {
    backgroundColor: colors.primarySoft,
  },
  alert: {
    backgroundColor: colors.dangerSoft,
  },
  title: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
  },
  description: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
  },
  safeText: {
    color: colors.primaryDark,
  },
  alertText: {
    color: colors.dangerText,
  },
});
