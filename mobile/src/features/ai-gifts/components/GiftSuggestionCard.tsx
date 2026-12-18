import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { colors, fonts, fontSize, spacing } from '@/theme';

import type { GiftFeedback, GiftSuggestion } from '../types/ai-gifts.types';

interface Props {
  suggestion: GiftSuggestion;
  feedback: GiftFeedback | null;
  isSaved: boolean;
  isSaving: boolean;
  onFeedback: (feedback: GiftFeedback | null) => void;
  onSave: () => void;
}

export function GiftSuggestionCard({
  suggestion,
  feedback,
  isSaved,
  isSaving,
  onFeedback,
  onSave,
}: Props) {
  const openProductLink = async () => {
    try {
      await Linking.openURL(suggestion.searchUrl);
    } catch {
      return;
    }
  };

  return (
    <Card style={styles.card}>
      <View style={styles.content}>
        <View style={styles.header}>
          <Badge label="Gợi ý AI" tone="primary" />
          <Text style={styles.category}>{suggestion.category}</Text>
        </View>

        <Text style={styles.name}>{suggestion.name}</Text>

        <Text style={styles.price}>{suggestion.estimatedVnd.toLocaleString('vi-VN')} VNĐ</Text>

        <View style={styles.reasonBox}>
          <Text style={styles.reasonLabel}>Vì sao phù hợp?</Text>
          <Text style={styles.reason}>{suggestion.reason}</Text>
        </View>

        <Pressable accessibilityRole="link" onPress={openProductLink} style={styles.link}>
          <Text style={styles.linkText}>Tham khảo sản phẩm</Text>
        </Pressable>

        <View style={styles.feedbackSection}>
          <Text style={styles.feedbackTitle}>M có thích gợi ý này không?</Text>

          <View style={styles.feedbackRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: feedback === 'LIKE' }}
              onPress={() => onFeedback(feedback === 'LIKE' ? null : 'LIKE')}
              style={[styles.feedbackButton, feedback === 'LIKE' && styles.feedbackSelected]}
            >
              <Text style={styles.feedbackText}>👍 Thích</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: feedback === 'DISLIKE' }}
              onPress={() => onFeedback(feedback === 'DISLIKE' ? null : 'DISLIKE')}
              style={[styles.feedbackButton, feedback === 'DISLIKE' && styles.feedbackSelected]}
            >
              <Text style={styles.feedbackText}>👎 Không thích</Text>
            </Pressable>
          </View>
        </View>

        <Button
          title={isSaved ? 'Đã lưu vào ý tưởng' : isSaving ? 'Đang lưu...' : 'Lưu vào ý tưởng'}
          icon={isSaved ? 'checkmark' : 'bookmark-outline'}
          onPress={onSave}
          disabled={isSaved || isSaving}
          loading={isSaving}
          variant={isSaved ? 'secondary' : 'primary'}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
  },
  content: {
    gap: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  category: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
  },
  name: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: fontSize.lg,
  },
  price: {
    color: colors.primary,
    fontFamily: fonts.bold,
    fontSize: fontSize.xl,
  },
  reasonBox: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: 12,
    padding: spacing.md,
    gap: spacing.xs,
  },
  reasonLabel: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
  },
  reason: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: fontSize.base,
    lineHeight: 21,
  },
  link: {
    alignSelf: 'flex-start',
    paddingVertical: spacing.xs,
  },
  linkText: {
    color: colors.primary,
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
    textDecorationLine: 'underline',
  },
  feedbackSection: {
    gap: spacing.sm,
  },
  feedbackTitle: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
  },
  feedbackRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  feedbackButton: {
    flex: 1,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
  },
  feedbackSelected: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  feedbackText: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
  },
});
