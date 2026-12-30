import { useEffect, useState } from 'react';

import { useAuthStore } from '@/store/auth.store';

import { hasExistingData } from '../api/onboarding.api';
import { useOnboardingStore } from '../store/onboarding.store';

export type OnboardingGate = 'loading' | 'show' | 'skip';

type DataCheck = boolean | 'error';

/**
 * Quyết định lần mở app này có hiện onboarding không: chỉ hiện khi thiết bị chưa xem xong
 * và hồ sơ hiện tại chưa có người nhận/sự kiện nào (người dùng cũ sẽ không bị hỏi lại).
 * Nếu không đọc được dữ liệu thì bỏ qua onboarding, nhưng KHÔNG ghi nhận là đã xong,
 * để lần mở sau còn kiểm tra lại.
 */
export function useOnboardingGate(): OnboardingGate {
  const profile = useAuthStore((state) => state.profile);
  const isSignedIn = useAuthStore((state) => state.status === 'authenticated');
  const isLoaded = useOnboardingStore((state) => state.isLoaded);
  const isCompleted = useOnboardingStore((state) => state.isCompleted);
  // Kết quả gắn với hồ sơ nào; đổi hồ sơ (đăng nhập, khách mới) thì kết quả cũ bị bỏ qua.
  const [check, setCheck] = useState<{ profile: string; value: DataCheck } | null>(null);

  useEffect(() => {
    void useOnboardingStore.getState().load();
  }, []);

  useEffect(() => {
    if (!isLoaded || isCompleted || isSignedIn || !profile) return;
    const dbName = profile.dbName;
    let isActive = true;
    hasExistingData(profile)
      .then((value) => {
        if (!isActive) return;
        setCheck({ profile: dbName, value });
        if (value) void useOnboardingStore.getState().complete();
      })
      .catch(() => {
        if (isActive) setCheck({ profile: dbName, value: 'error' });
      });
    return () => {
      isActive = false;
    };
  }, [isLoaded, isCompleted, isSignedIn, profile]);

  // Onboarding dành cho lần đầu dùng ở chế độ Khách; đã đăng nhập thì không hiện lại.
  if (isSignedIn) return 'skip';
  if (!isLoaded) return 'loading';
  if (isCompleted) return 'skip';
  // Chưa mở được hồ sơ (hiếm) thì vẫn cho xem onboarding; bước lưu sẽ báo lỗi nếu cần.
  if (!profile) return 'show';
  const current = check?.profile === profile.dbName ? check.value : null;
  if (current === null) return 'loading';
  if (current === 'error') return 'skip';
  return current ? 'skip' : 'show';
}
