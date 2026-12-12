import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { colors, fonts, fontSize, spacing } from '@/theme';

interface Props {
  /** Bước hiện tại, bắt đầu từ 1. */
  step: number;
  totalSteps: number;
  onBack: () => void;
  /** Không truyền thì ẩn nút "Bỏ qua" (bước cuối). */
  onSkip?: () => void;
}

/** Thanh trên cùng của các bước onboarding: quay lại, thanh tiến trình, bỏ qua. */
export function StepHeader({ step, totalSteps, onBack, onSkip }: Props) {
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Quay lại"
        hitSlop={4}
        onPress={onBack}
        style={styles.back}
      >
        <Icon name="chevron-back" size={22} />
      </Pressable>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={`Bước ${step} trên ${totalSteps}`}
        style={styles.progress}
      >
        {Array.from({ length: totalSteps }, (_, index) => (
          <View key={index} style={[styles.segment, index < step && styles.segmentDone]} />
        ))}
      </View>
      {onSkip ? (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={onSkip} style={styles.skip}>
          <Text style={styles.skipText}>Bỏ qua</Text>
        </Pressable>
      ) : (
        <View style={styles.skipPlaceholder} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: spacing.sm,
    paddingRight: spacing.screen,
    height: 44,
  },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  progress: { flex: 1, flexDirection: 'row', gap: 6, marginLeft: 12 },
  segment: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.borderSoft },
  segmentDone: { backgroundColor: colors.primary },
  skip: { marginLeft: 12, height: 44, justifyContent: 'center' },
  skipText: { fontFamily: fonts.medium, fontSize: fontSize.md, color: colors.textMuted },
  skipPlaceholder: { width: 56 },
});
