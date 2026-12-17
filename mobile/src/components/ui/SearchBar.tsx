import { Keyboard, StyleSheet, TextInput, View } from 'react-native';

import { colors, fonts, fontSize, radius } from '@/theme';

import { Icon } from './Icon';
import { IconButton } from './IconButton';

interface Props {
  label: string;
  actionLabel: string;
  value: string;
  onChangeText: (value: string) => void;
  onSearch: () => void;
}

export function SearchBar({
  label,
  actionLabel,
  value,
  onChangeText,
  onSearch,
}: Props) {
  const submit = () => {
    Keyboard.dismiss();
    onSearch();
  };

  return (
    <View style={styles.bar}>
      <Icon
        name="search"
        size={17}
        color={colors.placeholder}
      />
      <TextInput
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={colors.placeholder}
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={submit}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      <IconButton
        icon="arrow-forward"
        label={actionLabel}
        onPress={submit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingLeft: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 5,
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.text,
  },
});
