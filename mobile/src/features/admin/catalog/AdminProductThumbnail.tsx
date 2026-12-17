import { Feather } from '@expo/vector-icons';
import { Image, StyleSheet, View } from 'react-native';

import { colors, radius } from '@/theme';

interface Props {
  imageUrl?: string;
  size?: number;
}

export function AdminProductThumbnail({ imageUrl, size = 38 }: Props) {
  return (
    <View style={[styles.thumbnail, { width: size, height: size }]}>
      <Feather
        name="package"
        size={Math.round(size * 0.45)}
        color={colors.primary}
      />
      {imageUrl ? (
        <Image
          accessible={false}
          source={{ uri: imageUrl }}
          style={[StyleSheet.absoluteFill, { width: size, height: size }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  thumbnail: {
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
