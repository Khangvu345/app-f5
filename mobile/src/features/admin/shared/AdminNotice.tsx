import { Feather } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, fontSize, radius } from '@/theme';

const ICONS = {
  error: 'alert-circle',
  success: 'check-circle',
  info: 'info',
} as const;

interface Props {
  message: string;
  tone?: keyof typeof ICONS;
}

export function AdminNotice({ message, tone = 'info' }: Props) {
  const isError = tone === 'error';
  return (
    <View style={[styles.notice, isError && styles.error]}>
      <Feather
        name={ICONS[tone]}
        size={17}
        color={isError ? colors.danger : colors.primary}
      />
      <Text
        accessibilityRole={isError ? 'alert' : undefined}
        accessibilityLiveRegion={isError ? 'assertive' : 'polite'}
        style={[styles.text, isError && styles.errorText]}
      >
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  text: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
    color: colors.primaryDark,
  },
  error: { backgroundColor: colors.dangerSoft },
  errorText: { color: colors.danger },
});
