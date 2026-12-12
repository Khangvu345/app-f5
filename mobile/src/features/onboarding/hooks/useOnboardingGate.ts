import { useEffect, useState } from 'react';

import { useAuthStore } from '@/store/auth.store';

import { hasExistingData } from '../api/onboarding.api';
import { useOnboardingStore } from '../store/onboarding.store';

export type OnboardingGate = 'loading' | 'show' | 'skip';

/**
 * Quyết định lần mở app này có hiện onboarding không: chỉ hiện khi thiết bị chưa xem xong
 * và hồ sơ hiện tại chưa có người nhận/sự kiện nào (người dùng cũ sẽ không bị hỏi lại).
 */
export function useOnboardingGate(): OnboardingGate {
  const profile = useAuthStore((state) => state.profile);
  const isLoaded = useOnboardingStore((state) => state.isLoaded);
  const isCompleted = useOnboardingStore((state) => state.isCompleted);
  const [hasData, setHasData] = useState<boolean | null>(null);

  useEffect(() => {
    void useOnboardingStore.getState().load();
  }, []);

  useEffect(() => {
    if (!isLoaded || isCompleted || !profile) return;
    let isActive = true;
    hasExistingData(profile)
      .then((value) => {
        if (!isActive) return;
        setHasData(value);
        if (value) void useOnboardingStore.getState().complete();
      })
      .catch(() => {
        if (isActive) setHasData(false);
      });
    return () => {
      isActive = false;
    };
  }, [isLoaded, isCompleted, profile]);

  if (!isLoaded) return 'loading';
  if (isCompleted) return 'skip';
  // Chưa mở được hồ sơ (hiếm) thì vẫn cho xem onboarding; bước lưu sẽ báo lỗi nếu cần.
  if (!profile) return 'show';
  if (hasData === null) return 'loading';
  return hasData ? 'skip' : 'show';
}
