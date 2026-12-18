import { useEffect } from 'react';

import { useAuthStore } from '@/store/auth.store';

import { useOnboardingStore } from '../store/onboarding.store';

/**
 * Đánh dấu onboarding đã xong ngay khi có phiên đăng nhập thành công, dù đi bằng email, đăng ký
 * hay Google, và cả khi khôi phục phiên đã có. Chỉ trạng thái `authenticated` mới tính: đăng nhập
 * lỗi hoặc chưa gộp xong hồ sơ Khách thì vẫn giữ onboarding.
 */
export function useCompleteOnboardingOnSignIn() {
  const isSignedIn = useAuthStore((state) => state.status === 'authenticated');

  useEffect(() => {
    if (isSignedIn) void useOnboardingStore.getState().complete();
  }, [isSignedIn]);
}
