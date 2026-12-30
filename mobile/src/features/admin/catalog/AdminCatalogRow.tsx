import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatVnd } from '@/features/gifts/utils/formatVnd';
import { colors, fonts, fontSize } from '@/theme';
import type { Product } from '@/types/admin';

import { AdminProductThumbnail } from './AdminProductThumbnail';

export function AdminCatalogRow({
  item,
  divided,
}: {
  item: Product;
  divided: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Mở thông tin sản phẩm"
      style={({ pressed }) => [
        styles.row,
        divided && styles.divided,
        pressed && styles.rowPressed,
      ]}
      onPress={() =>
        router.push({
          pathname: '/admin/products/[id]',
          params: { id: item.productId },
        })
      }
    >
      <AdminProductThumbnail imageUrl={item.imageUrl} />
      <View style={styles.rowBody}>
        <Text
          style={styles.rowTitle}
          numberOfLines={2}
        >
          {item.title}
        </Text>
        <Text
          style={styles.rowMeta}
          numberOfLines={1}
        >
          #{item.productId} · {item.category || 'Chưa phân loại'}
        </Text>
      </View>
      <Text style={styles.price}>{formatVnd(item.priceVnd)}</Text>
      <Feather
        name="chevron-right"
        size={17}
        color={colors.placeholder}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 8,
  },
  divided: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  rowPressed: { backgroundColor: colors.primarySoft },
  rowBody: {
    flex: 1,
    gap: 3,
  },
  rowTitle: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.base,
    color: colors.text,
  },
  rowMeta: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
  price: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
    color: colors.primary,
    fontVariant: ['tabular-nums'],
    maxWidth: '32%',
    textAlign: 'right',
  },
});
