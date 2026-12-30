import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';

import { spacing } from '@/theme';

interface Props {
  isOpen: boolean;
  children: ReactNode;
}

// Đo chiều cao thực để bộ lọc mở êm cả khi người dùng tăng cỡ chữ.
export function FilterPanel({ isOpen, children }: Props) {
  const [height, setHeight] = useState(0);
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: isOpen ? 1 : 0,
      duration: 220,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [isOpen, progress]);

  return (
    <Animated.View
      accessibilityElementsHidden={!isOpen}
      importantForAccessibility={isOpen ? 'auto' : 'no-hide-descendants'}
      pointerEvents={isOpen ? 'auto' : 'none'}
      style={{
        overflow: 'hidden',
        height: Animated.multiply(progress, height),
        opacity: progress,
      }}
    >
      <Animated.View
        style={styles.inner}
        onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  inner: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    paddingTop: spacing.md,
  },
});
