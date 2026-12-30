import { Feather } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/theme';
const tabs = [
  ['/admin', 'activity', 'Tổng quan'],
  ['/admin/logs', 'file-text', 'Nhật ký'],
  ['/admin/limits', 'sliders', 'Hạn mức AI'],
  ['/admin/products', 'package', 'Sản phẩm'],
  ['/admin/users', 'users', 'Tài khoản'],
] as const;

export function AdminTabs() {
  const path = usePathname();
  return (
    <View
      style={styles.tabs}
      accessibilityRole="tablist"
    >
      {tabs.map(([url, icon, label]) => {
        const isSelected = path === url;
        const color = isSelected ? colors.primary : colors.placeholder;
        return (
          <Pressable
            key={url}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            onPress={() => {
              if (!isSelected) router.navigate(url);
            }}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
          >
            <Feather
              name={icon}
              size={21}
              color={color}
            />
            <Text
              style={{
                color,
                fontFamily: isSelected ? fonts.semiBold : fonts.medium,
                fontSize: 11,
              }}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    backgroundColor: colors.surface,
    flexDirection: 'row',
    borderTopColor: colors.borderSoft,
    borderTopWidth: 1,
    paddingHorizontal: 4,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
    gap: 5,
  },
  pressed: { backgroundColor: colors.primarySoft },
});
