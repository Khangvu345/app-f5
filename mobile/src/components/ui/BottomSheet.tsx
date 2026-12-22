import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, fontSize, spacing } from '@/theme';

interface Props {
  isVisible: boolean;
  animationType?: 'slide' | 'fade';
  title?: string;
  onClose: () => void;
  children: ReactNode;
}

export function BottomSheet({
  isVisible,
  title,
  onClose,
  children,
  animationType = 'slide',
}: Props) {
  const insets = useSafeAreaInsets();
  const [offset] = useState(() => new Animated.Value(0));
  const start = useRef({ x: 0, y: 0 });
  const reset = () => {
    Animated.spring(offset, { toValue: 0, useNativeDriver: true, overshootClamping: true }).start();
  };
  useEffect(() => {
    if (isVisible) offset.setValue(0);
  }, [isVisible, offset]);
  return (
    <Modal transparent animationType={animationType} visible={isVisible} onRequestClose={onClose}>
      {/* Modal là cửa sổ riêng nên cần tự đẩy sheet lên trên bàn phím. */}
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Đóng"
          style={styles.dismiss}
          onPress={onClose}
        />
        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: insets.bottom + spacing.md, transform: [{ translateY: offset }] },
          ]}
        >
          <View
            testID="sheet-drag-handle"
            style={styles.grip}
            onStartShouldSetResponder={() => true}
            onResponderGrant={({ nativeEvent }) => {
              offset.stopAnimation();
              start.current = { x: nativeEvent.pageX, y: nativeEvent.pageY };
            }}
            onResponderMove={({ nativeEvent }) => {
              offset.setValue(Math.max(0, nativeEvent.pageY - start.current.y));
            }}
            onResponderRelease={({ nativeEvent }) => {
              const dy = nativeEvent.pageY - start.current.y;
              const dx = nativeEvent.pageX - start.current.x;
              if (dy >= 48 && dy > Math.abs(dx)) onClose();
              reset();
            }}
            onResponderTerminate={reset}
          >
            <View pointerEvents="none" style={styles.handle} />
          </View>
          {title ? <Text style={styles.title}>{title}</Text> : null}
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  dismiss: { flex: 1 },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: spacing.screen,
    gap: spacing.md,
  },
  grip: {
    height: 28,
    marginBottom: -spacing.md,
    paddingTop: spacing.sm,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
  title: { fontFamily: fonts.bold, fontSize: fontSize.lg, color: colors.text },
});
