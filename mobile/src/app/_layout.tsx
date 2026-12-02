import {
  BeVietnamPro_400Regular,
  BeVietnamPro_500Medium,
  BeVietnamPro_600SemiBold,
  BeVietnamPro_700Bold,
} from '@expo-google-fonts/be-vietnam-pro';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { reconcileAccountDeletions } from '@/services/storage/account-actions';
import { useAuthStore } from '@/store/auth.store';
import { colors, spacing } from '@/theme';

async function hydrateApp() {
  await reconcileAccountDeletions(true).catch(() => undefined);
  await useAuthStore.getState().hydrate();
  void reconcileAccountDeletions().catch(() => undefined);
}

export default function RootLayout() {
  const status = useAuthStore((state) => state.status);
  const [hasFonts, fontError] = useFonts({
    BeVietnamPro_400Regular,
    BeVietnamPro_500Medium,
    BeVietnamPro_600SemiBold,
    BeVietnamPro_700Bold,
  });
  const [hasStartupError, setStartupError] = useState(false);
  const [isStarting, setIsStarting] = useState(true);
  const hydrate = useCallback(() => {
    void hydrateApp()
      .catch(() => setStartupError(true))
      .finally(() => setIsStarting(false));
  }, []);

  const retryStartup = () => {
    setStartupError(false);
    setIsStarting(true);
    hydrate();
  };

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void reconcileAccountDeletions().catch(() => undefined);
        void useAuthStore
          .getState()
          .checkExpiry()
          .catch(() => setStartupError(true));
      }
    });
    hydrate();
    return () => {
      subscription.remove();
    };
  }, [hydrate]);

  if (hasStartupError || status === 'error') {
    return (
      <View style={styles.loading}>
        <Text style={styles.error}>Không thể mở dữ liệu trên thiết bị. Vui lòng thử lại.</Text>
        <Button title="Thử lại" onPress={retryStartup} />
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
  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(app)" />
        <Stack.Protected guard={!isAuthenticated}>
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
