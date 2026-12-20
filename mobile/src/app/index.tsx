// Route goc: chuyen huong theo trang thai dang nhap.
// Khong co file nay, app mo len se vao "/" ma khong co route nao khop -> +not-found.
// Thu tu: ADMIN vao /admin, phien bi khoa ve /login, roi moi xet onboarding lan dau mo app.
import { Redirect } from 'expo-router';

import { useOnboardingGate } from '@/features/onboarding/hooks/useOnboardingGate';
import { useAuthStore } from '@/store/auth.store';

export default function Index() {
  const status = useAuthStore((state) => state.status);
  const role = useAuthStore((state) => state.user?.role);
  const gate = useOnboardingGate();

  if (status === 'loading') {
    return null;
  }

  if (status === 'authenticated' && role === 'ADMIN') return <Redirect href="/admin" />;
  if (status === 'locked') return <Redirect href="/login" />;
  if (gate === 'loading') return null;
  return <Redirect href={gate === 'show' ? '/onboarding' : '/(app)/(tabs)'} />;
}
