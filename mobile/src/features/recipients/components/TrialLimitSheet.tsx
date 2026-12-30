import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { UsageProgress } from '@/components/ui/UsageProgress';
import { getTrialUsage } from '@/services/storage/local-storage';
import { colors, fonts, fontSize } from '@/theme';

interface Props {
  isVisible: boolean;
  onClose: () => void;
}

/** Thông báo khi khách dùng hết lượt tạo người nhận. */
export function TrialLimitSheet({ isVisible, onClose }: Props) {
  const [used, setUsed] = useState<number | null>(null);
  useEffect(() => {
    if (!isVisible) return;
    let isActive = true;
    void getTrialUsage()
      .then((usage) => {
        if (isActive) setUsed(usage.recipient);
      })
      .catch(() => undefined);
    return () => {
      isActive = false;
    };
  }, [isVisible]);

  function handleLogin() {
    onClose();
    router.push('/(auth)/login');
  }

  function handleRegister() {
    onClose();
    router.push('/(auth)/register');
  }

  return (
    <BottomSheet isVisible={isVisible} title="Bạn đã hết lượt dùng thử" onClose={onClose}>
      <Text style={styles.message}>
        Chế độ dùng thử chỉ cho tạo tối đa 2 người nhận. Hãy đăng nhập để thêm không giới hạn và giữ
        dữ liệu của bạn.
      </Text>
      {used !== null ? <UsageProgress label="Người nhận đã dùng" used={used} limit={2} /> : null}
      <Button title="Đăng nhập" onPress={handleLogin} />
      <Button title="Đăng ký miễn phí" variant="secondary" onPress={handleRegister} />
      <Button title="Để sau" variant="secondary" onPress={onClose} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  message: {
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    lineHeight: 22,
    color: colors.textMuted,
  },
});
