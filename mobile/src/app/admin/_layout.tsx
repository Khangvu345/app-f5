import { Stack } from 'expo-router';

import { useAdminSession } from '@/features/admin/shared/use-admin-query';

export default function AdminLayout() {
  const session = useAdminSession();
  if (!session) return null;
  return <Stack key={session.expectedSession} screenOptions={{ headerShown: false }} />;
}
