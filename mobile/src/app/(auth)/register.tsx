import { Link, router } from 'expo-router';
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
import { ProviderLogin } from '@/components/ui/ProviderLogin';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';
import { toApiError } from '@/utils/api-error';

export default function RegisterScreen() {
  const register = useAuthStore((state) => state.register);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [hasAgreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const onSubmit = async () => {
    if (!fullName.trim() || !email.trim() || !password) {
      setError('Vui lòng nhập đầy đủ thông tin.');
      return;
    }

    if (password.length < 8) {
      setError('Mật khẩu phải có ít nhất 8 ký tự.');
      return;
    }

    if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      setError('Mật khẩu phải bao gồm cả chữ cái và chữ số.');
      return;
    }

    if (!hasAgreed) {
      setError('Vui lòng đồng ý với điều khoản sử dụng và chính sách quyền riêng tư.');
      return;
    }

    setError(null);
    setIsLoading(true);

    try {
      await register({
        displayName: fullName.trim(),
        email: email.trim(),
        password,
      });

      const role = useAuthStore.getState().user?.role;

      if (role === 'ADMIN') {
        router.replace('/admin');
      } else {
        router.replace('/(app)/(tabs)');
      }
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Screen isFlush>
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.form}>
            <View style={styles.heading}>
              <Text style={styles.title}>Tạo tài khoản</Text>
              <Text style={styles.subtitle}>
                Tạo tài khoản để quản lý và tiếp tục sử dụng GiftMate.
              </Text>
            </View>

            <View style={styles.notice}>
              <Text style={styles.noticeTitle}>Lưu ý về dữ liệu dùng thử</Text>
              <Text style={styles.noticeText}>
                Dữ liệu dùng thử được lưu trên thiết bị. Hãy đăng nhập để tiếp tục sử dụng tài khoản
                của bạn.
              </Text>
            </View>

            <View style={styles.fields}>
              <TextField
                label="Họ và tên"
                value={fullName}
                onChangeText={setFullName}
                placeholder="Nhập họ và tên của bạn"
                autoCapitalize="words"
                autoComplete="name"
                isRequired
              />

              <TextField
                label="Email"
                value={email}
                onChangeText={setEmail}
                placeholder="example@email.com"
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                isRequired
              />

              <TextField
                label="Mật khẩu"
                value={password}
                onChangeText={setPassword}
                placeholder="Nhập mật khẩu"
                secureTextEntry
                autoComplete="new-password"
                isRequired
                hint="Tối thiểu 8 ký tự, bao gồm cả chữ cái và chữ số."
              />
            </View>

            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: hasAgreed }}
              onPress={() => {
                setAgreed((current) => !current);
                setError(null);
              }}
              style={styles.consent}
            >
              <View style={[styles.checkbox, hasAgreed && styles.checkboxChecked]}>
                {hasAgreed ? <Text style={styles.checkmark}>✓</Text> : null}
              </View>

              <Text style={styles.consentText}>
                Tôi đã đọc và đồng ý với <Text style={styles.consentLink}>Điều khoản sử dụng</Text>{' '}
                và <Text style={styles.consentLink}>Chính sách quyền riêng tư</Text> của GiftMate.
              </Text>
            </Pressable>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <Button
              title="Tạo tài khoản"
              onPress={onSubmit}
              loading={isLoading}
              disabled={!hasAgreed}
            />

            <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>Hoặc tiếp tục với</Text>
              <View style={styles.dividerLine} />
            </View>

            <View style={styles.providers}>
              <ProviderLogin needsConsent={!hasAgreed} />
            </View>

            <View style={styles.footer}>
              <Text style={styles.footerText}>Đã có tài khoản? </Text>
              <Link href="/login" style={styles.footerLink}>
                Đăng nhập
              </Link>
            </View>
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
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xl,
  },
  form: {
    flexGrow: 1,
    gap: spacing.lg,
  },
  heading: {
    gap: spacing.sm,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: fontSize.title,
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    lineHeight: 21,
    color: colors.textMuted,
  },
  notice: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    gap: spacing.xs,
  },
  noticeTitle: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
    color: colors.primaryDark,
  },
  noticeText: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    lineHeight: 20,
    color: colors.text,
  },
  fields: {
    gap: spacing.md,
  },
  consent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  checkbox: {
    width: 20,
    height: 20,
    marginTop: 1,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 5,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  checkmark: {
    color: colors.primaryText,
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 16,
  },
  consentText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    lineHeight: 19,
    color: colors.textMuted,
  },
  consentLink: {
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  error: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.danger,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
  providers: {
    gap: spacing.sm,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingTop: spacing.xs,
  },
  footerText: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  footerLink: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
    color: colors.primary,
  },
});
