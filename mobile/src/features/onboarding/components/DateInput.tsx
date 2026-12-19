import { StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, fonts, fontSize, radius } from '@/theme';

interface DateInputProps {
  label: string;
  value: string;
  placeholder: string;
  maxLength: number;
  hasError: boolean;
  /** Chỉ nhận chữ số; ký tự khác bị bỏ khi gõ. */
  onChange: (value: string) => void;
  editable?: boolean;
}

/** Ô nhập một phần ngày (ngày, tháng hoặc năm) dùng chung cho bước 1 và bước 2 của onboarding. */
export function DateInput({
  label,
  value,
  placeholder,
  maxLength,
  hasError,
  onChange,
  editable = true,
}: DateInputProps) {
  return (
    <View style={styles.cell}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        editable={editable}
        keyboardType="number-pad"
        maxLength={maxLength}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        value={value}
        onChangeText={(text) => onChange(text.replace(/\D/g, ''))}
        style={[styles.input, hasError && styles.inputError]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  cell: { flex: 1, gap: 4 },
  label: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },
  input: {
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
});
