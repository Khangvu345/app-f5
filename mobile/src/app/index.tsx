// Route goc: chuyen huong theo trang thai dang nhap.
// Khong co file nay, app mo len se vao "/" ma khong co route nao khop -> +not-found.
// Lan dau mo app (chua co du lieu) thi vao onboarding truoc.
import { Redirect } from 'expo-router';

import { useOnboardingGate } from '@/features/onboarding/hooks/useOnboardingGate';
import { useAuthStore } from '@/store/auth.store';

export default function Index() {
  const status = useAuthStore((state) => state.status);
  const gate = useOnboardingGate();

  if (status === 'loading' || gate === 'loading') {
    return null;
  }

  return <Redirect href={gate === 'show' ? '/onboarding' : '/(app)/(tabs)'} />;
}
