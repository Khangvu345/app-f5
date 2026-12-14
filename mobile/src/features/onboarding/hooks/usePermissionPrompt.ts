import { useCallback, useEffect, useState } from 'react';

import { useNotificationPermission } from '@/features/notifications/hooks/useNotificationPermission';
import { useAuthStore } from '@/store/auth.store';

import { saveDefaultReminders } from '../api/onboarding.api';
import { useOnboardingStore } from '../store/onboarding.store';

/** Có quyền thông báo thì đặt lịch nhắc mặc định cho dịp vừa tạo ở onboarding (nếu có). */
async function remindNewOccasion(eventId: string | null): Promise<void> {
  const profile = useAuthStore.getState().profile;
  if (!profile || !eventId) return;
  await saveDefaultReminders(profile, eventId).catch(() => undefined);
}

/**
 * SCR-01d: sau onboarding, đề nghị bật thông báo ngay trên Trang chủ (người dùng đã thấy lợi ích).
 * Nếu quyền đã có sẵn thì không hỏi, chỉ đặt lịch nhắc.
 */
export function usePermissionPrompt() {
  const prompt = useOnboardingStore((state) => state.permissionPrompt);
  const { permission, refresh, request, openSettings } = useNotificationPermission();
  const [isVisible, setIsVisible] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);

  const close = useCallback(() => {
    setIsVisible(false);
    useOnboardingStore.getState().setPermissionPrompt(null);
  }, []);

  useEffect(() => {
    if (!prompt) return;
    let isActive = true;
    void refresh().then((current) => {
      if (!isActive) return;
      if (current.status === 'granted') {
        useOnboardingStore.getState().setPermissionPrompt(null);
        void remindNewOccasion(prompt.eventId);
        return;
      }
      setIsVisible(true);
    });
    return () => {
      isActive = false;
    };
  }, [prompt, refresh]);

  const enable = useCallback(async () => {
    const eventId = prompt?.eventId ?? null;
    setIsRequesting(true);
    const next = await request();
    if (next.status === 'granted') await remindNewOccasion(eventId);
    setIsRequesting(false);
    close();
  }, [prompt, request, close]);

  return {
    isVisible,
    eventTitle: prompt?.eventTitle ?? '',
    permission,
    isRequesting,
    enable,
    openSettings,
    close,
  };
}
