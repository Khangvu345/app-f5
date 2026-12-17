import { ScrollView, StyleSheet, Text } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Header } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { colors, fonts, fontSize, spacing } from '@/theme';

import { useChangePassword } from '../hooks/useChangePassword';

export function ChangePasswordScreen() {
  const form = useChangePassword();

  return (
    <Screen isFlush edges={['left', 'right']}>
      <Header variant="bar" title="Đổi mật khẩu" leftLabel="Quay lại" />

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.description}>Nhập mật khẩu hiện tại và mật khẩu mới của bạn.</Text>

        <TextField
          label="Mật khẩu hiện tại"
          value={form.currentPassword}
          onChangeText={form.setCurrentPassword}
          secureTextEntry
          isRequired
          error={form.errors.currentPassword}
          placeholder="Nhập mật khẩu hiện tại"
        />

        <TextField
          label="Mật khẩu mới"
          value={form.newPassword}
          onChangeText={form.setNewPassword}
          secureTextEntry
          isRequired
          error={form.errors.newPassword}
          placeholder="Nhập mật khẩu mới"
        />

        <TextField
          label="Xác nhận mật khẩu mới"
          value={form.confirmPassword}
          onChangeText={form.setConfirmPassword}
          secureTextEntry
          isRequired
          error={form.errors.confirmPassword}
          placeholder="Nhập lại mật khẩu mới"
        />

        {form.error ? <Text style={styles.error}>{form.error}</Text> : null}

        {form.isSuccess ? <Text style={styles.success}>Đổi mật khẩu thành công.</Text> : null}

        <Button
          title="Đổi mật khẩu"
          onPress={() => void form.submit()}
          loading={form.isSaving}
          disabled={form.isSaving}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.screen,
    gap: spacing.md,
  },
  description: {
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    color: colors.textMuted,
  },
  error: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.danger,
  },
  success: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.primary,
  },
});
