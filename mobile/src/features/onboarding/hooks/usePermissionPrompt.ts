import { useCallback, useEffect, useState } from 'react';

import { notificationScheduler } from '@/features/notifications/api/notification.scheduler';
import { useNotificationPermission } from '@/features/notifications/hooks/useNotificationPermission';
import { reconcileReminders } from '@/services/storage/local-storage';

import { useOnboardingStore } from '../store/onboarding.store';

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
        void reconcileReminders(notificationScheduler).catch(() => undefined);
        useOnboardingStore.getState().setPermissionPrompt(null);
        return;
      }
      setIsVisible(true);
    });
    return () => {
      isActive = false;
    };
  }, [prompt, refresh]);

  const enable = useCallback(async () => {
    setIsRequesting(true);
    const next = await request();
    setIsRequesting(false);
    if (next.status === 'granted') {
      // Lịch nhắc mặc định đã lưu khi tạo dịp; giờ có quyền thì đặt lên hệ điều hành.
      await reconcileReminders(notificationScheduler).catch(() => undefined);
    }
    close();
  }, [request, close]);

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
