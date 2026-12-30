import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, fontSize, radius, spacing } from '@/theme';

import type { ProductSuggestion } from '../services/suggestions';

export function SourceProductCard({
  product,
  number,
  compact = false,
}: {
  product: ProductSuggestion;
  number?: number;
  compact?: boolean;
}) {
  const [failedImage, setFailedImage] = useState<string>();
  const [failedLink, setFailedLink] = useState<string>();
  const { imageUrl, purchaseUrl, storeAddress } = product;
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        {imageUrl?.startsWith('https://') && failedImage !== imageUrl ? (
          <Image
            key={imageUrl}
            style={styles.picture}
            source={{ uri: imageUrl }}
            onError={() => setFailedImage(imageUrl)}
            accessibilityLabel={product.title}
          />
        ) : (
          <View style={styles.picture}>
            <Text style={styles.gift} accessibilityLabel="Quà tặng">
              🎁
            </Text>
          </View>
        )}
        <View style={styles.summary}>
          <Text style={styles.title}>
            {number !== undefined ? `${number}. ` : ''}
            {product.title}
          </Text>
          <Text style={styles.price}>{product.priceVnd.toLocaleString('vi-VN')} ₫</Text>
        </View>
      </View>
      {!compact ? (
        <>
          <Text style={styles.detail}>{product.reason}</Text>
          {storeAddress ? <Text style={styles.address}>{storeAddress}</Text> : null}
          {purchaseUrl?.startsWith('https://') ? (
            <Pressable
              accessibilityRole="link"
              onPress={() => {
                setFailedLink(undefined);
                void Linking.openURL(purchaseUrl).catch(() => setFailedLink(purchaseUrl));
              }}
            >
              <Text style={styles.link}>Xem nơi mua ↗</Text>
            </Pressable>
          ) : null}
          {purchaseUrl && failedLink === purchaseUrl ? (
            <Text accessibilityRole="alert">Không mở được liên kết.</Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  picture: {
    width: 60,
    height: 60,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gift: { fontSize: 26 },
  summary: { flex: 1, gap: spacing.xs },
  title: { fontFamily: fonts.semiBold, color: colors.text, fontSize: fontSize.md },
  price: { fontFamily: fonts.bold, color: colors.primary, fontSize: fontSize.lg },
  detail: { fontFamily: fonts.regular, color: colors.text, lineHeight: 21 },
  address: { fontFamily: fonts.regular, color: colors.textMuted, fontSize: fontSize.sm },
  link: { color: colors.primary, fontFamily: fonts.semiBold, paddingVertical: spacing.sm },
});
