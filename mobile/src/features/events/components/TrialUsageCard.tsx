import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { ProgressBar } from '@/features/events/components/ProgressBar';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';

interface TrialUsage {
  recipient: number;
  event: number;
  reminder: number;
  idea: number;
}

interface Props {
  usage: TrialUsage | null;
}

export function TrialUsageCard({ usage }: Props) {
  const items = [
    { key: 'recipient', label: 'Người nhận', count: usage?.recipient, limit: 2 },
    { key: 'event', label: 'Sự kiện', count: usage?.event, limit: 3 },
    { key: 'reminder', label: 'Nhắc nhở', count: usage?.reminder, limit: 3 },
    { key: 'idea', label: 'Ý tưởng quà tặng', count: usage?.idea, limit: 5 },
  ];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Đăng nhập để tiếp tục dùng dữ liệu trên thiết bị này"
      onPress={() => router.push('/(auth)/login')}
    >
      <Card style={styles.card}>
        <View style={styles.header}>
          <View style={styles.icon}>
            <Icon name="gift-outline" size={22} color={colors.primary} />
          </View>

          <View style={styles.heading}>
            <Text style={styles.title}>Bạn đang dùng thử</Text>
            <Text style={styles.muted}>Dữ liệu hiện chỉ được lưu trên thiết bị này</Text>
          </View>

          <Badge label="Khách" tone="primary" />
        </View>

        <View style={styles.usageList}>
          {items.map((item) => (
            <View key={item.key} style={styles.usageItem}>
              <View style={styles.labels}>
                <Text style={styles.usageLabel}>{item.label}</Text>
                <Text style={styles.value}>
                  {item.count === undefined ? `--/${item.limit}` : `${item.count}/${item.limit}`}
                </Text>
              </View>

              <ProgressBar
                label={item.label}
                percent={
                  item.count === undefined
                    ? 0
                    : (Math.min(item.count, item.limit) / item.limit) * 100
                }
              />
            </View>
          ))}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>
            Đăng nhập để tiếp tục sử dụng dữ liệu trên thiết bị này
          </Text>
          <Icon name="chevron-forward" size={18} color={colors.primary} />
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    gap: spacing.md,
    borderColor: colors.primarySoft,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  icon: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  heading: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    color: colors.text,
  },
  muted: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  usageList: {
    gap: spacing.md,
  },
  usageItem: {
    gap: spacing.xs,
  },
  labels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  usageLabel: {
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  value: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
    color: colors.text,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
  },
  footerText: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
    color: colors.primary,
  },
});
