import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import {
  RELATIONSHIP_LABELS,
  type Relationship,
} from '@/features/recipients/types/recipients.types';
import { NAME_MAX } from '@/features/recipients/utils/recipientForm';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';

import { useOnboardingFlow } from '../hooks/useOnboardingFlow';
import { useOnboardingStore } from '../store/onboarding.store';
import { validateRecipientName } from '../utils/onboardingDraft';

import { StepHeader } from './StepHeader';

const RELATIONSHIP_CHOICES: readonly Relationship[] = [
  'FAMILY',
  'PARTNER',
  'FRIEND',
  'COLLEAGUE',
  'TEACHER',
];

/** SCR-01b: bước 1 – nhập tên người nhận đầu tiên, quan hệ không bắt buộc. */
export function RecipientStepScreen() {
  const name = useOnboardingStore((state) => state.name);
  const relationship = useOnboardingStore((state) => state.relationship);
  const flow = useOnboardingFlow();
  const [error, setError] = useState<string | null>(null);

  const handleContinue = () => {
    const nameError = validateRecipientName(name);
    setError(nameError);
    if (nameError) return;
    router.push('/onboarding/occasion');
  };

  const toggleRelationship = (value: Relationship) => {
    useOnboardingStore.getState().setRelationship(relationship === value ? null : value);
  };

  return (
    <Screen isFlush>
      <StepHeader
        step={1}
        totalSteps={2}
        onBack={() => router.back()}
        onSkip={() => void flow.skip()}
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.step}>Bước 1/2</Text>
          <Text accessibilityRole="header" style={styles.title}>
            Bạn muốn nhớ dịp của ai trước?
          </Text>
          <Text style={styles.subtitle}>
            Chỉ cần tên. Sở thích và các thông tin khác có thể thêm sau.
          </Text>

          <View style={styles.field}>
            <TextField
              label="Tên hoặc cách gọi"
              isRequired
              placeholder="VD: Mẹ, Minh Anh, Cô Lan"
              value={name}
              maxLength={NAME_MAX}
              autoCapitalize="words"
              returnKeyType="next"
              error={error ?? undefined}
              style={styles.input}
              onChangeText={(value) => {
                useOnboardingStore.getState().setName(value);
                if (error) setError(null);
              }}
              onSubmitEditing={handleContinue}
            />
          </View>

          <Text style={styles.groupLabel}>
            Quan hệ <Text style={styles.optional}>(không bắt buộc)</Text>
          </Text>
          <View style={styles.chips}>
            {RELATIONSHIP_CHOICES.map((value) => (
              <Chip
                key={value}
                tone="choice"
                label={RELATIONSHIP_LABELS[value]}
                isSelected={relationship === value}
                onPress={() => toggleRelationship(value)}
              />
            ))}
          </View>
        </ScrollView>
        <View style={styles.footer}>
          <Button title="Tiếp tục" onPress={handleContinue} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.screen, paddingTop: spacing.lg, paddingBottom: spacing.lg },
  step: { fontFamily: fonts.semiBold, fontSize: fontSize.sm, color: colors.textMuted },
  title: {
    marginTop: 7,
    fontFamily: fonts.bold,
    fontSize: 26,
    lineHeight: 32.5,
    color: colors.text,
  },
  subtitle: {
    marginTop: spacing.sm,
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    lineHeight: 22.5,
    color: colors.textMuted,
  },
  field: { marginTop: spacing.lg },
  input: { minHeight: 52, borderRadius: radius.md, fontSize: 16, paddingHorizontal: 14 },
  groupLabel: {
    marginTop: 22,
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
    color: colors.text,
  },
  optional: { fontFamily: fonts.regular, color: colors.textMuted },
  chips: { marginTop: 10, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  footer: { paddingHorizontal: spacing.screen, paddingBottom: spacing.md },
});
