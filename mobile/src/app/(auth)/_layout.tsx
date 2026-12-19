import { Stack } from 'expo-router';

import { useAuthStore } from '@/store/auth.store';

export default function AuthLayout() {
  const isLocked = useAuthStore((state) => state.status === 'locked');
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="forgot-password" />
      <Stack.Protected guard={!isLocked}>
        <Stack.Screen name="register" />
      </Stack.Protected>
    </Stack>
  );
}
