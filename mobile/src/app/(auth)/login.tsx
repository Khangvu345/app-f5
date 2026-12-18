import { Link, router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ProviderLogin } from '@/components/ui/ProviderLogin';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize, spacing } from '@/theme';
import { toApiError } from '@/utils/api-error';

export default function LoginScreen() {
  const login = useAuthStore((state) => state.login);
  const isLocked = useAuthStore((state) => state.status === 'locked');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const onSubmit = async () => {
    if (!email.trim() || !password) {
      setError('Vui lòng nhập email và mật khẩu.');
      return;
    }
    setError(null);
    setIsLoading(true);
    try {
      await login({ email: email.trim(), password });
      router.replace(useAuthStore.getState().user?.role === 'ADMIN' ? '/admin' : '/(app)/(tabs)');
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Screen>
      <KeyboardAvoidingView style={styles.screen} behavior="padding">
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Đăng nhập</Text>
          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
          />
          <TextField
            label="Mật khẩu"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
          />
          <Link href="/forgot-password" style={styles.forgot}>
            Quên mật khẩu?
          </Link>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button title="Đăng nhập" onPress={onSubmit} loading={isLoading} />
          <ProviderLogin />
          {!isLocked ? (
            <>
              <Link href="/(app)/(tabs)">Quay lại dùng thử</Link>
              <View style={styles.footer}>
                <Text style={styles.muted}>Chưa có tài khoản? </Text>
                <Link href="/register" style={styles.link}>
                  Đăng ký
                </Link>
              </View>
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  form: { flexGrow: 1, justifyContent: 'center', gap: spacing.md },
  title: { fontFamily: fonts.bold, fontSize: fontSize.xl, color: colors.text },
  error: { fontFamily: fonts.regular, color: colors.danger, fontSize: fontSize.sm },
  footer: { flexDirection: 'row', justifyContent: 'center' },
  muted: { fontFamily: fonts.regular, color: colors.textMuted },
  link: { fontFamily: fonts.semiBold, color: colors.primary },
  forgot: {
    alignSelf: 'flex-end',
    fontFamily: fonts.semiBold,
    color: colors.primary,
    paddingVertical: spacing.sm,
  },
});
