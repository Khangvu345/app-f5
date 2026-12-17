import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Header } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { GiftSuggestionForm } from '@/features/ai-gifts/components/GiftSuggestionForm';
import { GiftSuggestionList } from '@/features/ai-gifts/components/GiftSuggestionList';
import { useAiGiftSuggestions } from '@/features/ai-gifts/hooks/useAiGiftSuggestions';
import { colors, fonts, spacing } from '@/theme';

export function AiGiftScreen() {
  const {
    values,
    setValues,
    recipients,
    suggestions,
    feedbacks,
    savedIds,
    isSaving,
    errorMessage,
    noticeMessage,
    generateSuggestions,
    updateFeedback,
    saveSuggestion,
  } = useAiGiftSuggestions();

  return (
    <Screen isFlush edges={['left', 'right']}>
      <Header title="Khám phá" />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.intro}>
          <Text style={styles.title}>Tìm món quà phù hợp</Text>
          <Text style={styles.description}>
            Chọn người nhận, dịp đặc biệt và sở thích để nhận những gợi ý quà tặng dành riêng cho
            họ.
          </Text>
        </View>

        <GiftSuggestionForm
          values={values}
          recipients={recipients}
          onChange={setValues}
          onSubmit={generateSuggestions}
        />

        {errorMessage ? (
          <View style={styles.messageError}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        {noticeMessage ? (
          <View style={styles.messageSuccess}>
            <Text style={styles.successText}>{noticeMessage}</Text>
          </View>
        ) : null}

        <View style={styles.results}>
          <Text style={styles.sectionTitle}>Gợi ý dành cho bạn</Text>
          <Text style={styles.sectionDescription}>
            Tối đa 3 ý tưởng quà tặng phù hợp với lựa chọn của bạn.
          </Text>

          <GiftSuggestionList
            suggestions={suggestions}
            feedbacks={feedbacks}
            savedIds={savedIds}
            isSaving={isSaving}
            onFeedback={updateFeedback}
            onSave={saveSuggestion}
          />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.screen,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  intro: {
    gap: spacing.xs,
  },
  title: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 22,
  },
  description: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
  },
  messageError: {
    backgroundColor: colors.dangerSoft,
    borderRadius: 10,
    padding: spacing.md,
  },
  errorText: {
    color: colors.dangerText,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  messageSuccess: {
    backgroundColor: colors.primarySoft,
    borderRadius: 10,
    padding: spacing.md,
  },
  successText: {
    color: colors.primaryDark,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  results: {
    gap: spacing.sm,
  },
  sectionTitle: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 18,
  },
  sectionDescription: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
  },
});
