import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { useAuthStore } from '@/store/auth.store';

import { saveOnboarding } from '../api/onboarding.api';
import { useOnboardingStore } from '../store/onboarding.store';
import type { OccasionFields } from '../types/onboarding.types';
import { GENERIC_PROMPT_TITLE } from '../utils/onboardingDraft';

const HOME = '/(app)/(tabs)';

/** Các hành động kết thúc onboarding: Hoàn tất, Bỏ qua bước này, Bỏ qua, Tôi đã có tài khoản. */
export function useOnboardingFlow() {
  const profile = useAuthStore((state) => state.profile);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isBusy = useRef(false);

  /** Lưu người nhận (và dịp nếu có), rồi về Trang chủ và đề nghị bật thông báo. */
  const finish = useCallback(
    async (occasion: OccasionFields | null) => {
      if (isBusy.current) return;
      if (!profile) {
        setError('Chưa mở được dữ liệu trên thiết bị. Vui lòng thử lại.');
        return;
      }
      isBusy.current = true;
      setIsSaving(true);
      setError(null);
      try {
        const { name, relationship } = useOnboardingStore.getState();
        const result = await saveOnboarding(profile, { name, relationship }, occasion);
        if (result.status === 'limit-reached') {
          setError('Bạn đã dùng hết lượt dùng thử. Hãy đăng nhập để thêm tiếp.');
          return;
        }
        const store = useOnboardingStore.getState();
        await store.complete();
        store.resetDraft();
        store.setPermissionPrompt({
          eventTitle: result.eventTitle ?? GENERIC_PROMPT_TITLE,
          eventId: result.eventId,
        });
        if (router.canDismiss()) router.dismissAll();
        router.replace(HOME);
      } catch {
        setError('Không lưu được. Vui lòng thử lại.');
      } finally {
        isBusy.current = false;
        setIsSaving(false);
      }
    },
    [profile],
  );

  /** Bỏ qua cả onboarding: vào thẳng Trang chủ trống, không hỏi quyền thông báo. */
  const skip = useCallback(async () => {
    const store = useOnboardingStore.getState();
    await store.complete();
    store.resetDraft();
    if (router.canDismiss()) router.dismissAll();
    router.replace(HOME);
  }, []);

  const openLogin = useCallback(async () => {
    await useOnboardingStore.getState().complete();
    router.push('/(auth)/login');
  }, []);

  return { finish, skip, openLogin, isSaving, error };
}
