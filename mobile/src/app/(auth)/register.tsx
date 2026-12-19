import { Link, router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ProviderLogin } from '@/components/ui/ProviderLogin';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize, spacing } from '@/theme';
import { toApiError } from '@/utils/api-error';

export default function RegisterScreen() {
  const register = useAuthStore((state) => state.register);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [hasConsent, setHasConsent] = useState(false);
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
    if (!hasConsent) {
      setError('Vui lòng đồng ý với Điều khoản sử dụng để đăng ký.');
      return;
    }
    setError(null);
    setIsLoading(true);
    try {
      await register({ displayName: fullName.trim(), email: email.trim(), password });
      router.replace('/(app)/(tabs)');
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
          <Text style={styles.title}>Tạo tài khoản</Text>
          <TextField label="Họ và tên" value={fullName} onChangeText={setFullName} />
          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
          />
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: hasConsent }}
            onPress={() => setHasConsent((consent) => !consent)}
            style={styles.consent}
          >
            <Icon
              name={hasConsent ? 'checkbox-outline' : 'square-outline'}
              color={colors.primary}
              size={22}
            />
            <Text style={styles.muted}>Tôi đồng ý với Điều khoản sử dụng.</Text>
          </Pressable>
          <TextField
            label="Mật khẩu"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button title="Đăng ký" onPress={onSubmit} loading={isLoading} />
          <ProviderLogin needsConsent={!hasConsent} />
          <View style={styles.footer}>
            <Text style={styles.muted}>Đã có tài khoản? </Text>
            <Link href="/login" style={styles.link}>
              Đăng nhập
            </Link>
          </View>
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
  consent: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  muted: { fontFamily: fonts.regular, color: colors.textMuted },
  link: { fontFamily: fonts.semiBold, color: colors.primary },
});
