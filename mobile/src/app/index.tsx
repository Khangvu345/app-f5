// Route goc: chuyen huong theo trang thai dang nhap.
// Khong co file nay, app mo len se vao "/" ma khong co route nao khop -> +not-found.
import { Redirect } from 'expo-router';

import { useAuthStore } from '@/store/auth.store';

export default function Index() {
  const status = useAuthStore((state) => state.status);
  const role = useAuthStore((state) => state.user?.role);

  if (status === 'loading') {
    return null;
  }

  if (status === 'authenticated' && role === 'ADMIN') {
    return <Redirect href="/admin" />;
  }

  if (status === 'locked') {
    return <Redirect href="/login" />;
  }

  return <Redirect href="/(app)/(tabs)" />;
}
