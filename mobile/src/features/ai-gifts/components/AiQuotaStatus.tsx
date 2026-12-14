import { ActivityIndicator, StyleSheet, Text } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type { AiQuota } from '@/services/api/ai.api';
import { colors, fontSize, fonts, spacing } from '@/theme';

interface Props {
  quota?: AiQuota;
  error: string;
  isLoading: boolean;
  onRefresh: () => void;
}

export function AiQuotaStatus({ quota, error, isLoading, onRefresh }: Props) {
  return (
    <Card style={styles.panel}>
      {isLoading ? (
        <ActivityIndicator color={colors.primary} accessibilityLabel="Đang tải hạn mức AI" />
      ) : (
        <>
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}
          {quota ? (
            <>
              <Text accessibilityLiveRegion="polite" style={styles.title}>
                {quota.planType === 'FREE' ? 'Free' : 'Premium'} · Còn{' '}
                {quota.requestsRemainingToday}/{quota.requestsPerDay} lượt hôm nay
              </Text>
              <Text style={styles.detail}>
                Tối đa {quota.suggestionsPerRequest} món mỗi lượt · Làm mới lúc 00:00 giờ Việt Nam
              </Text>
              {quota.requestsRemainingToday === 0 ? (
                <Text style={styles.error}>Bạn đã hết lượt gợi ý AI hôm nay.</Text>
              ) : null}
            </>
          ) : null}
          <Button title="Cập nhật hạn mức" variant="secondary" onPress={onRefresh} />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  panel: { padding: spacing.md, gap: spacing.sm },
  title: { color: colors.text, fontFamily: fonts.semiBold, fontSize: fontSize.md },
  detail: { color: colors.textMuted, fontFamily: fonts.regular, fontSize: fontSize.sm },
  error: { color: colors.danger, fontFamily: fonts.medium, fontSize: fontSize.sm },
});
