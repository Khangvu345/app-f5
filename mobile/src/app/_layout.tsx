import {
  BeVietnamPro_400Regular,
  BeVietnamPro_500Medium,
  BeVietnamPro_600SemiBold,
  BeVietnamPro_700Bold,
} from '@expo-google-fonts/be-vietnam-pro';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import {
  useCompleteOnboardingOnSignIn,
  useResetOnboardingOnSignOut,
} from '@/features/onboarding/hooks/useCompleteOnboardingOnSignIn';
import { MissingLocalProfileError } from '@/services/storage/local-storage';
import { sessionStorage } from '@/services/storage/session-storage';
import { recoverAccountDeletions } from '@/store/account-actions';
import { useAuthStore } from '@/store/auth.store';
import { colors, spacing } from '@/theme';

async function initializeSession() {
  if ((await sessionStorage.get())?.user.role !== 'ADMIN') await recoverAccountDeletions();
  await useAuthStore.getState().hydrate();
}

const defaultStartupError = 'Không thể mở dữ liệu trên thiết bị. Vui lòng thử lại.';

function startupErrorMessage(error: unknown) {
  return error instanceof MissingLocalProfileError
    ? 'Thiếu dữ liệu hồ sơ trên thiết bị. ' +
        'Hãy khôi phục đầy đủ dữ liệu ứng dụng từ cùng một bản sao lưu, rồi thử lại.'
    : defaultStartupError;
}

export default function RootLayout() {
  const status = useAuthStore((state) => state.status);
  const role = useAuthStore((state) => state.user?.role);
  useCompleteOnboardingOnSignIn();
  useResetOnboardingOnSignOut();
  const [hasFonts, fontError] = useFonts({
    BeVietnamPro_400Regular,
    BeVietnamPro_500Medium,
    BeVietnamPro_600SemiBold,
    BeVietnamPro_700Bold,
  });
  const [startupError, setStartupError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(true);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void (async () => {
          if (
            useAuthStore.getState().status !== 'locked' &&
            (await sessionStorage.get())?.user.role !== 'ADMIN'
          ) {
            await recoverAccountDeletions();
          }
          await useAuthStore.getState().checkExpiry();
        })().catch((error) => setStartupError(startupErrorMessage(error)));
      }
    });
    void initializeSession()
      .catch((error) => setStartupError(startupErrorMessage(error)))
      .finally(() => setIsStarting(false));
    return () => {
      subscription.remove();
    };
  }, []);

  if (startupError || status === 'error') {
    return (
      <View style={styles.loading}>
        <Text style={styles.error}>{startupError ?? defaultStartupError}</Text>
        <Button
          title="Thử lại"
          onPress={() => {
            setStartupError(null);
            setIsStarting(true);
            void initializeSession()
              .catch((error) => setStartupError(startupErrorMessage(error)))
              .finally(() => setIsStarting(false));
          }}
        />
      </View>
    );
  }
  if (isStarting || status === 'loading' || (!hasFonts && !fontError)) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  const isAuthenticated = status === 'authenticated';
  const isAdmin = isAuthenticated && role === 'ADMIN';
  // Đường dẫn / dùng chung cho index và nhóm (app). Chọn đích được phép khi đổi vai trò.
  const landing = isAdmin ? '/admin' : status === 'locked' ? '/login' : '/(app)/(tabs)';
  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!isAdmin && status !== 'locked'} redirectTo={landing}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={isAdmin} redirectTo={landing}>
          <Stack.Screen name="admin" />
        </Stack.Protected>
        <Stack.Protected guard={!isAuthenticated} redirectTo={landing}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  error: { color: colors.danger, textAlign: 'center' },
});
