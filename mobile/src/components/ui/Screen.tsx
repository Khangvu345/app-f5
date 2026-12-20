import type { ReactNode } from 'react';
import { KeyboardAvoidingView, StyleSheet, type ViewStyle } from 'react-native';
import { type Edge, SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@/theme';

interface Props {
  children: ReactNode;
  style?: ViewStyle;
  /** Bỏ padding mặc định khi màn hình tự quản lý bố cục (header, danh sách...). */
  isFlush?: boolean;
  edges?: readonly Edge[];
}

/**
 * Khung màn hình dùng chung. Nội dung tự co lên khi bàn phím mở để không che ô đang nhập.
 * Android (Expo SDK 54+) luôn chạy tràn viền nên cửa sổ không tự co lại; vì vậy dùng `padding`
 * cho cả hai nền tảng thay vì chỉ iOS.
 */
export function Screen({ children, style, isFlush, edges }: Props) {
  return (
    <SafeAreaView edges={edges} style={[styles.root, isFlush ? null : styles.padded]}>
      <KeyboardAvoidingView behavior="padding" style={[styles.content, style]}>
        {children}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  padded: { padding: spacing.lg },
  content: { flex: 1 },
});
