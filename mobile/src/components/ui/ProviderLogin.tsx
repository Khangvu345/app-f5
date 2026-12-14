import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { googleUnavailableReason } from '@/services/google-sign-in';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize } from '@/theme';
import { toApiError } from '@/utils/api-error';

import { Button } from './Button';

export function ProviderLogin({ needsConsent = false }: { needsConsent?: boolean }) {
  const googleLogin = useAuthStore((state) => state.googleLogin);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const unavailable = googleUnavailableReason();

  const handlePress = async () => {
    setError(null);
    setIsLoading(true);
    try {
      if (await googleLogin()) {
        router.replace(useAuthStore.getState().user?.role === 'ADMIN' ? '/admin' : '/(app)/(tabs)');
      }
    } catch (e) {
      const failure = toApiError(e);
      setError(
        failure.code === 'OAUTH_NOT_CONFIGURED'
          ? 'Đăng nhập Google chưa được cấu hình. Bạn có thể đăng nhập bằng email.'
          : failure.message,
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <Button
        title="Tiếp tục với Google"
        variant="secondary"
        disabled={!!unavailable || needsConsent}
        loading={isLoading}
        onPress={handlePress}
      />
      {unavailable ? <Text style={styles.hint}>{unavailable}</Text> : null}
      {!unavailable && needsConsent ? (
        <Text style={styles.hint}>Đồng ý với Điều khoản sử dụng để tiếp tục với Google.</Text>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button
        title="Tiếp tục với Apple (chưa hỗ trợ)"
        variant="secondary"
        disabled
        onPress={() => {}}
      />
    </>
  );
}

const styles = StyleSheet.create({
  hint: { fontFamily: fonts.regular, color: colors.textMuted, fontSize: fontSize.sm },
  error: { fontFamily: fonts.regular, color: colors.danger, fontSize: fontSize.sm },
});
