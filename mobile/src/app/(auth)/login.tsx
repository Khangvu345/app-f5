import { Link, router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ProviderLogin } from '@/components/ui/ProviderLogin';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';
import { toApiError } from '@/utils/api-error';

export default function LoginScreen() {
  const login = useAuthStore((state) => state.login);
  const isLocked = useAuthStore((state) => state.status === 'locked');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const validate = () => {
    let isValid = true;

    setEmailError(undefined);
    setPasswordError(undefined);
    setFormError(undefined);

    if (!email.trim()) {
      setEmailError('Vui lòng nhập email.');
      isValid = false;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setEmailError('Email không đúng định dạng.');
      isValid = false;
    }

    if (!password) {
      setPasswordError('Vui lòng nhập mật khẩu.');
      isValid = false;
    }

    return isValid;
  };

  const onSubmit = async () => {
    if (!validate()) return;

    setIsLoading(true);
    setFormError(undefined);

    try {
      await login({
        email: email.trim(),
        password,
      });

      const role = useAuthStore.getState().user?.role;

      if (role === 'ADMIN') {
        router.replace('/admin');
      } else {
        router.replace('/(app)/(tabs)');
      }
    } catch (error) {
      const apiError = toApiError(error);

      if (apiError.code === 'INVALID_CREDENTIALS') {
        setFormError('Email hoặc mật khẩu không đúng.');
      } else {
        setFormError(apiError.message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Screen style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.logo}>
            <View style={styles.logoIcon}>
              <Icon name="gift-outline" size={30} color={colors.primaryText} />
            </View>
            <Text style={styles.logoText}>GiftMate</Text>
          </View>

          <View style={styles.heading}>
            <Text style={styles.title}>Chào mừng trở lại</Text>
            <Text style={styles.description}>
              Đăng nhập để tiếp tục dùng dữ liệu trên thiết bị này.
            </Text>
          </View>

          <View style={styles.fields}>
            <TextField
              label="Email"
              value={email}
              onChangeText={(value) => {
                setEmail(value);
                setEmailError(undefined);
                setFormError(undefined);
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

            <View style={styles.passwordWrapper}>
              <TextField
                label="Mật khẩu"
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  setPasswordError(undefined);
                  setFormError(undefined);
                }}
                placeholder="••••••••"
                secureTextEntry={!isPasswordVisible}
                autoComplete="password"
                textContentType="password"
                error={passwordError}
                style={[styles.input, styles.passwordInput]}
              />

              <View style={styles.eyeButton}>
                <Text
                  onPress={() => setIsPasswordVisible((value) => !value)}
                  style={styles.eyeText}
                  accessibilityRole="button"
                  accessibilityLabel={isPasswordVisible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  <Icon
                    name={isPasswordVisible ? 'eye-off-outline' : 'eye-outline'}
                    size={22}
                    color={colors.textMuted}
                  />
                </Text>
              </View>
            </View>
          </View>

          {formError ? <Text style={styles.formError}>{formError}</Text> : null}

          <View style={styles.forgotPassword}>
            <Link href="/forgot-password" style={styles.forgotPasswordText}>
              Quên mật khẩu?
            </Link>
          </View>

          <Button title="Đăng nhập" onPress={onSubmit} loading={isLoading} />

          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>hoặc</Text>
            <View style={styles.dividerLine} />
          </View>

          <ProviderLogin />

          {!isLocked ? (
            <>
              <View style={styles.footer}>
                <Text style={styles.footerText}>Chưa có tài khoản? </Text>
                <Link href="/register" style={styles.footerLink}>
                  Đăng ký
                </Link>
              </View>

              <Link
                href="/(app)/(tabs)"
                style={styles.trialLink}
                accessibilityRole="link"
                accessibilityLabel="Quay lại dùng thử với dữ liệu trên thiết bị này"
              >
                Quay lại dùng thử
              </Link>
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  keyboard: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
  logo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  logoIcon: {
    width: 56,
    height: 54,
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
  heading: {
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: fontSize.title,
    color: colors.text,
  },
  description: {
    fontFamily: fonts.regular,
    fontSize: fontSize.lg,
    lineHeight: 25,
    color: colors.textMuted,
  },
  fields: {
    gap: spacing.md,
  },
  input: {
    minHeight: 60,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.lg,
  },
  passwordWrapper: {
    position: 'relative',
  },
  passwordInput: {
    paddingRight: 52,
  },
  eyeButton: {
    position: 'absolute',
    right: spacing.md,
    top: 38,
    height: 48,
    justifyContent: 'center',
  },
  eyeText: {
    padding: spacing.xs,
  },
  formError: {
    marginTop: spacing.sm,
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.danger,
  },
  forgotPassword: {
    alignItems: 'flex-end',
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  forgotPasswordText: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    color: colors.primary,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginVertical: spacing.md,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    color: colors.textMuted,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: spacing.lg,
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
  trialLink: {
    alignSelf: 'center',
    marginTop: spacing.md,
    fontFamily: fonts.medium,
    fontSize: fontSize.md,
    color: colors.textMuted,
    textDecorationLine: 'underline',
  },
});
