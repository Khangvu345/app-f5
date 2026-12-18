import { StyleSheet, Text, View } from 'react-native';

import { EmptyState } from '@/components/ui/EmptyState';
import { fonts, fontSize, spacing, colors } from '@/theme';

import type { GiftFeedback, GiftSuggestion } from '../types/ai-gifts.types';

import { GiftSuggestionCard } from './GiftSuggestionCard';

interface Props {
  suggestions: GiftSuggestion[];
  feedbacks: Record<string, GiftFeedback | null>;
  savedIds: string[];
  isSaving: boolean;
  onFeedback: (id: string, feedback: GiftFeedback | null) => void;
  onSave: (suggestion: GiftSuggestion) => void;
}

export function GiftSuggestionList({
  suggestions,
  feedbacks,
  savedIds,
  isSaving,
  onFeedback,
  onSave,
}: Props) {
  if (suggestions.length === 0) {
    return (
      <EmptyState
        icon="gift-outline"
        title="Chưa có gợi ý quà"
        description="Hãy nhập thông tin người nhận và chọn Gợi ý quà để khám phá những món quà phù hợp."
      />
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        <Text style={styles.title}>Gợi ý dành cho m</Text>
        <Text style={styles.subtitle}>Tìm thấy {suggestions.length} món quà phù hợp</Text>
      </View>

      {suggestions.map((suggestion) => (
        <GiftSuggestionCard
          key={suggestion.id}
          suggestion={suggestion}
          feedback={feedbacks[suggestion.id] ?? null}
          isSaved={savedIds.includes(suggestion.id)}
          isSaving={isSaving}
          onFeedback={(feedback) => onFeedback(suggestion.id, feedback)}
          onSave={() => onSave(suggestion)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  heading: {
    gap: spacing.xs,
  },
  title: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: fontSize.lg,
  },
  subtitle: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
  },
});
