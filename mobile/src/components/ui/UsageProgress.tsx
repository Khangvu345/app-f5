import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, fontSize, radius } from '@/theme';

interface Props {
  /** Nhãn mô tả, ví dụ "Người nhận đã dùng". */
  label: string;
  used: number;
  limit: number;
}

/** Thanh tiến độ dùng thử, ví dụ "Người nhận đã dùng 2/2". Không vượt quá 100%. */
export function UsageProgress({ label, used, limit }: Props) {
  const ratio = limit > 0 ? Math.min(Math.max(used / limit, 0), 1) : 0;
  return (
    <View style={styles.container}>
      <Text style={styles.label}>
        {label} {used}/{limit}
      </Text>
      <View style={styles.track} accessibilityRole="progressbar">
        <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  label: { fontFamily: fonts.medium, fontSize: fontSize.sm, color: colors.text },
  track: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  fill: { height: 8, borderRadius: radius.pill, backgroundColor: colors.primary },
});
