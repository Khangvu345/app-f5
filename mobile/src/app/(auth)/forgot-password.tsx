import { router } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [message, setMessage] = useState<string | null>(null);

  function handleSubmit() {
    setEmailError(undefined);
    setMessage(null);

    const normalizedEmail = email.trim();

    if (!normalizedEmail) {
      setEmailError('Vui lòng nhập email.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setEmailError('Email không đúng định dạng.');
      return;
    }

    setMessage(
      'Giao diện đã sẵn sàng. Chức năng gửi email đặt lại mật khẩu cần được kết nối với Backend.',
    );
  }

  return (
    <Screen isFlush>
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại đăng nhập"
            onPress={() => router.replace('/(auth)/login')}
            style={styles.backButton}
          >
            <Icon name="arrow-back-outline" size={22} color={colors.text} />
            <Text style={styles.backText}>Đăng nhập</Text>
          </Pressable>

          <View style={styles.logoRow}>
            <View style={styles.logoIcon}>
              <Icon name="gift-outline" size={24} color={colors.primaryText} />
            </View>
            <Text style={styles.logoText}>GiftMate</Text>
          </View>

          <View style={styles.illustration}>
            <Icon name="mail-outline" size={42} color={colors.primary} />
          </View>

          <View style={styles.heading}>
            <Text style={styles.title}>Quên mật khẩu?</Text>
            <Text style={styles.description}>
              Đừng lo lắng! Hãy nhập địa chỉ email bạn đã dùng để đăng ký tài khoản. Chúng tôi sẽ
              hướng dẫn bạn lấy lại quyền truy cập.
            </Text>
          </View>

          <View style={styles.form}>
            <TextField
              label="Địa chỉ email"
              value={email}
              onChangeText={(value) => {
                setEmail(value);
                setEmailError(undefined);
                setMessage(null);
              }}
              placeholder="ban@email.com"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              error={emailError}
              style={styles.input}
            />

            {message ? (
              <View style={styles.notice}>
                <Icon name="information-circle-outline" size={20} color={colors.primary} />
                <Text style={styles.noticeText}>{message}</Text>
              </View>
            ) : null}

            <Button title="Gửi yêu cầu đặt lại mật khẩu" onPress={handleSubmit} />
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>Nhớ lại mật khẩu rồi? </Text>
            <Pressable onPress={() => router.replace('/(auth)/login')}>
              <Text style={styles.footerLink}>Đăng nhập ngay</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  keyboard: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 40,
    alignSelf: 'flex-start',
  },
  backText: {
    fontFamily: fonts.medium,
    fontSize: fontSize.md,
    color: colors.text,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
    marginBottom: spacing.lg,
  },
  logoIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: {
    fontFamily: fonts.bold,
    fontSize: fontSize.xl,
    color: colors.text,
  },
  illustration: {
    width: 88,
    height: 88,
    borderRadius: radius.xl,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginTop: spacing.xl,
    marginBottom: spacing.xl,
  },
  heading: {
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: fontSize.title,
    lineHeight: 38,
    color: colors.text,
    textAlign: 'center',
  },
  description: {
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    lineHeight: 24,
    color: colors.textMuted,
    textAlign: 'center',
  },
  form: {
    gap: spacing.lg,
  },
  input: {
    minHeight: 56,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.lg,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  noticeText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    lineHeight: 21,
    color: colors.text,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: spacing.xl,
  },
  footerText: {
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    color: colors.textMuted,
  },
  footerLink: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    color: colors.primary,
  },
});
