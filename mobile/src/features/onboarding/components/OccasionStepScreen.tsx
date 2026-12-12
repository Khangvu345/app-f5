import { router } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Screen } from '@/components/ui/Screen';
import type { CalendarType } from '@/features/events/types/events.types';
import { Checkbox } from '@/features/notifications/components/Checkbox';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';

import { useOnboardingFlow } from '../hooks/useOnboardingFlow';
import { useOnboardingStore } from '../store/onboarding.store';
import type { OccasionErrors, OccasionFields } from '../types/onboarding.types';
import { EMPTY_OCCASION, OCCASION_OPTIONS, validateOccasion } from '../utils/onboardingDraft';

import { SegmentedControl } from './SegmentedControl';
import { StepHeader } from './StepHeader';

const CALENDAR_OPTIONS: readonly { value: CalendarType; label: string }[] = [
  { value: 'SOLAR', label: 'Dương lịch' },
  { value: 'LUNAR', label: 'Âm lịch' },
];

interface DateInputProps {
  label: string;
  value: string;
  placeholder: string;
  maxLength: number;
  hasError: boolean;
  onChange: (value: string) => void;
}

function DateInput({ label, value, placeholder, maxLength, hasError, onChange }: DateInputProps) {
  return (
    <View style={styles.dateCell}>
      <Text style={styles.dateLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        keyboardType="number-pad"
        maxLength={maxLength}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        value={value}
        onChangeText={(text) => onChange(text.replace(/\D/g, ''))}
        style={[styles.dateInput, hasError && styles.inputError]}
      />
    </View>
  );
}

/** SCR-01c: bước 2 – thêm một dịp lặp hằng năm cho người nhận vừa nhập. */
export function OccasionStepScreen() {
  const name = useOnboardingStore((state) => state.name);
  const flow = useOnboardingFlow();
  const [fields, setFields] = useState<OccasionFields>(EMPTY_OCCASION);
  const [errors, setErrors] = useState<OccasionErrors>({});

  const update = <K extends keyof OccasionFields>(key: K, value: OccasionFields[K]) => {
    setFields((current) => ({ ...current, [key]: value }));
    if (errors.date || errors.year) setErrors({});
  };

  const handleFinish = () => {
    const nextErrors = validateOccasion(fields, name);
    setErrors(nextErrors);
    if (nextErrors.date || nextErrors.year) return;
    void flow.finish(fields);
  };

  const yearLabel = fields.occasion === 'BIRTHDAY' ? 'Tôi không nhớ năm sinh' : 'Không cần năm';

  return (
    <Screen isFlush>
      <StepHeader step={2} totalSteps={2} onBack={() => router.back()} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.step}>Bước 2/2</Text>
          <Text accessibilityRole="header" style={styles.title}>
            Thêm một ngày đặc biệt của {name.trim()}
          </Text>

          <Text style={styles.groupLabel}>Loại dịp</Text>
          <View style={styles.chips}>
            {OCCASION_OPTIONS.map((option) => (
              <Chip
                key={option.value}
                tone="choice"
                label={option.label}
                isSelected={fields.occasion === option.value}
                onPress={() => update('occasion', option.value)}
              />
            ))}
          </View>

          <Text style={styles.groupLabel}>Ngày</Text>
          <View style={styles.dateRow}>
            <DateInput
              label="Ngày"
              placeholder="DD"
              maxLength={2}
              value={fields.day}
              hasError={Boolean(errors.date)}
              onChange={(value) => update('day', value)}
            />
            <DateInput
              label="Tháng"
              placeholder="MM"
              maxLength={2}
              value={fields.month}
              hasError={Boolean(errors.date)}
              onChange={(value) => update('month', value)}
            />
            {fields.isYearUnknown ? (
              <View style={styles.dateCell}>
                <Text style={styles.dateLabel}>Năm</Text>
                <View style={styles.yearSkipped}>
                  <Text style={styles.yearSkippedText}>Không cần</Text>
                </View>
              </View>
            ) : (
              <DateInput
                label="Năm"
                placeholder="YYYY"
                maxLength={4}
                value={fields.year}
                hasError={Boolean(errors.year)}
                onChange={(value) => update('year', value)}
              />
            )}
          </View>
          {errors.date ? <Text style={styles.error}>{errors.date}</Text> : null}
          {errors.year ? <Text style={styles.error}>{errors.year}</Text> : null}

          <View style={styles.checkRow}>
            <Checkbox
              size={20}
              label={yearLabel}
              isChecked={fields.isYearUnknown}
              onChange={(value) => update('isYearUnknown', value)}
            />
            <Text
              style={styles.checkText}
              onPress={() => update('isYearUnknown', !fields.isYearUnknown)}
            >
              {yearLabel}
            </Text>
          </View>

          <Text style={[styles.groupLabel, styles.calendarLabel]}>Loại lịch</Text>
          <View style={styles.segment}>
            <SegmentedControl
              label="Loại lịch"
              value={fields.calendarType}
              options={CALENDAR_OPTIONS}
              onChange={(value) => update('calendarType', value)}
            />
          </View>
          <Text style={styles.hint}>
            Lặp lại hằng năm. Mặc định nhắc trước 14, 7, 3, 1 ngày và đúng ngày.
          </Text>
          {flow.error ? <Text style={styles.error}>{flow.error}</Text> : null}
        </ScrollView>

        <View style={styles.footer}>
          <Button title="Hoàn tất" loading={flow.isSaving} onPress={handleFinish} />
          <Pressable
            accessibilityRole="button"
            disabled={flow.isSaving}
            onPress={() => void flow.finish(null)}
            style={styles.link}
          >
            <Text style={styles.linkText}>Bỏ qua bước này</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.lg - 2,
    paddingBottom: spacing.lg,
  },
  step: { fontFamily: fonts.semiBold, fontSize: fontSize.sm, color: colors.textMuted },
  title: {
    marginTop: 7,
    fontFamily: fonts.bold,
    fontSize: 26,
    lineHeight: 32.5,
    color: colors.text,
  },
  groupLabel: {
    marginTop: 20,
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
    color: colors.text,
  },
  calendarLabel: { marginTop: spacing.md },
  chips: { marginTop: 8, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  dateRow: { marginTop: 8, flexDirection: 'row', gap: spacing.sm },
  dateCell: { flex: 1, gap: 4 },
  dateLabel: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },
  dateInput: {
    height: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    color: colors.text,
  },
  inputError: { borderColor: colors.danger },
  yearSkipped: {
    height: 48,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  yearSkippedText: {
    fontFamily: fonts.regular,
    fontSize: fontSize.base,
    color: colors.placeholder,
  },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, marginTop: 8 },
  checkText: { fontFamily: fonts.regular, fontSize: fontSize.base, color: colors.text },
  segment: { marginTop: 8 },
  hint: {
    marginTop: 7,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textMuted,
  },
  error: {
    marginTop: 6,
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.danger,
  },
  footer: { paddingHorizontal: spacing.screen, paddingBottom: spacing.md },
  link: { height: 44, marginTop: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontFamily: fonts.medium, fontSize: fontSize.md, color: colors.primary },
});
