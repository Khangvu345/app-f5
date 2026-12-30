import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { BottomSheet } from '@/components/ui/BottomSheet';
import { Icon } from '@/components/ui/Icon';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';
import type { CategoryCount } from '@/types/admin';

interface Props {
  categories: CategoryCount[];
  value?: string;
  onSelect: (category?: string) => void;
}

function categoryLabel(name?: string) {
  if (name === undefined) return 'Tất cả danh mục';
  return name || 'Chưa phân loại';
}

export function CategoryPicker({ categories, value, onSelect }: Props) {
  const { height } = useWindowDimensions();
  const [isOpen, setIsOpen] = useState(false);
  const total = categories.reduce((sum, group) => sum + group.count, 0);
  const options = [{ name: undefined, count: total }, ...categories];
  const title = categoryLabel(value);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Chọn danh mục"
        style={styles.trigger}
        onPress={() => setIsOpen(true)}
      >
        <Icon
          name="grid-outline"
          size={18}
          color={colors.primary}
        />
        <Text
          numberOfLines={1}
          style={styles.name}
        >
          {title}
        </Text>
        {value === undefined && categories.length > 0 && (
          <Text style={styles.count}>{categories.length} danh mục</Text>
        )}
        <Icon
          name="chevron-down"
          size={18}
          color={colors.textMuted}
        />
      </Pressable>
      <BottomSheet
        isVisible={isOpen}
        title={`Chọn danh mục (${categories.length})`}
        animationType="fade"
        onClose={() => setIsOpen(false)}
      >
        <ScrollView style={{ maxHeight: height * 0.76 }}>
          {options.map(({ name, count }) => {
            const isSelected = name === value;
            const label = categoryLabel(name);
            return (
              <Pressable
                key={name === undefined ? 'all' : 'group-' + name}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                style={({ pressed }) => [
                  styles.row,
                  (pressed || isSelected) && styles.selected,
                ]}
                onPress={() => {
                  setIsOpen(false);
                  onSelect(name);
                }}
              >
                <View style={styles.icon}>
                  {isSelected && (
                    <Icon
                      name="checkmark"
                      color={colors.primary}
                      size={19}
                    />
                  )}
                </View>
                <Text
                  style={[styles.name, isSelected && styles.selectedText]}
                >
                  {label}
                </Text>
                <Text style={styles.count}>
                  {count.toLocaleString('vi-VN')} sản phẩm
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    gap: 10,
    minHeight: 46,
    borderColor: colors.borderSoft,
    borderWidth: 1,
  },
  name: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: fontSize.base,
    color: colors.text,
  },
  count: {
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    gap: spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  icon: { width: 19 },
  selected: { backgroundColor: colors.primarySoft },
  selectedText: {
    fontFamily: fonts.semiBold,
    color: colors.primaryDark,
  },
});
