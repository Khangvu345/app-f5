import { router } from 'expo-router';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
} from 'react-native';

import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { colors, fonts, fontSize, spacing } from '@/theme';

import { usePasswordReset } from '../hooks/usePasswordReset';

const titles = {
  email: 'Quên mật khẩu?',
  code: 'Đặt lại mật khẩu',
  done: 'Đã đổi mật khẩu',
};

export function ForgotPasswordScreen() {
  const form = usePasswordReset();
  const { step, isBusy, seconds, error } = form;

  return (
    <Screen>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.form}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.title}>{titles[step]}</Text>
          {step === 'email' && (
            <>
              <Text style={styles.hint}>
                Nhập email đã đăng ký để nhận mã đặt lại mật khẩu. {resetHint}
              </Text>
              <TextField
                label="Email"
                value={form.email}
                onChangeText={form.setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                editable={!isBusy}
              />
            </>
          )}
          {step === 'code' && (
            <>
              <Text style={styles.hint}>
                Kiểm tra email {form.email} để lấy mã 8 chữ số. Mã có hiệu lực
                trong 10 phút. {resetHint}
              </Text>
              <TextField
                label="Mã xác nhận"
                value={form.code}
                onChangeText={form.setCode}
                keyboardType="number-pad"
                maxLength={8}
                autoComplete="one-time-code"
                editable={!isBusy}
              />
              <TextField
                label="Mật khẩu mới"
                hint="Từ 8 đến 72 ký tự, tối đa 72 byte UTF-8."
                value={form.password}
                onChangeText={form.setPassword}
                secureTextEntry
                autoComplete="new-password"
                editable={!isBusy}
              />
              <TextField
                label="Xác nhận mật khẩu mới"
                value={form.confirmation}
                onChangeText={form.setConfirmation}
                secureTextEntry
                autoComplete="new-password"
                editable={!isBusy}
              />
            </>
          )}
          {error && (
            <Text
              accessibilityRole="alert"
              style={styles.error}
            >
              {error}
            </Text>
          )}
          {step === 'email' && (
            <Button
              title="Gửi mã"
              onPress={form.sendCode}
              loading={isBusy}
            />
          )}
          {step === 'code' && (
            <>
              <Button
                title="Đặt lại mật khẩu"
                onPress={form.submit}
                loading={isBusy}
              />
              <Button
                title={seconds ? `Gửi lại mã sau ${seconds}s` : 'Gửi lại mã'}
                variant="secondary"
                disabled={isBusy || seconds > 0}
                onPress={form.sendCode}
              />
              <Button
                title="Dùng email khác"
                variant="secondary"
                disabled={isBusy}
                onPress={form.changeEmail}
              />
            </>
          )}
          {step === 'done' && (
            <Text style={styles.hint}>
              Hãy đăng nhập lại bằng mật khẩu mới.
            </Text>
          )}
          <Button
            title="Quay lại đăng nhập"
            variant={step === 'done' ? 'primary' : 'secondary'}
            disabled={isBusy}
            onPress={() => router.dismissTo('/login')}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  form: { flexGrow: 1, justifyContent: 'center', gap: spacing.md },
  title: {
    fontFamily: fonts.bold,
    fontSize: fontSize.xl,
    color: colors.text,
  },
  hint: { fontFamily: fonts.regular, color: colors.textMuted },
  error: { fontFamily: fonts.regular, color: colors.danger },
});

const resetHint =
  'Chỉ tài khoản đang hoạt động có mật khẩu GiftMate mới nhận được mã. Nếu bạn chỉ dùng Google, hãy chọn “Tiếp tục với Google” ở màn hình đăng nhập.';
