import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useNotificationPermission } from '@/features/notifications/hooks/useNotificationPermission';
import { useAuthStore } from '@/store/auth.store';

import { saveDefaultReminders } from '../api/onboarding.api';
import { useOnboardingStore } from '../store/onboarding.store';
import type { PermissionPrompt } from '../types/onboarding.types';

/** Có quyền thông báo thì đặt lịch nhắc mặc định cho dịp vừa tạo ở onboarding (nếu có). */
async function remindNewOccasion(prompt: PermissionPrompt): Promise<void> {
  const profile = useAuthStore.getState().profile;
  // Chỉ đặt nhắc trong đúng hồ sơ đã tạo dịp.
  if (!profile || !prompt.eventId || profile.dbName !== prompt.dbName) return;
  await saveDefaultReminders(profile, prompt.eventId).catch(() => undefined);
}

/**
 * SCR-01d: sau onboarding, đề nghị bật thông báo ngay trên Trang chủ (người dùng đã thấy lợi ích).
 * Nếu quyền đã có sẵn thì không hỏi, chỉ đặt lịch nhắc.
 */
export function usePermissionPrompt() {
  const storedPrompt = useOnboardingStore((state) => state.permissionPrompt);
  const dbName = useAuthStore((state) => state.profile?.dbName);
  // Lời nhắc của hồ sơ khác (vừa đăng nhập/đăng xuất) không được hiện ở hồ sơ này.
  const prompt = storedPrompt && storedPrompt.dbName === dbName ? storedPrompt : null;
  const { permission, refresh, request, openSettings } = useNotificationPermission();
  const [isVisible, setIsVisible] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);

  const close = useCallback(() => {
    setIsVisible(false);
    useOnboardingStore.getState().setPermissionPrompt(null);
  }, []);

  // Sau khi mở Cài đặt, lời nhắc vẫn hiện; khi quay lại app thì kiểm tra lại quyền.
  useEffect(() => {
    if (!isVisible || !prompt) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void refresh().then((current) => {
        if (current.status !== 'granted') return;
        void remindNewOccasion(prompt);
        close();
      });
    });
    return () => subscription.remove();
  }, [isVisible, prompt, refresh, close]);

  useEffect(() => {
    if (!prompt) return;
    let isActive = true;
    void refresh().then((current) => {
      if (!isActive) return;
      if (current.status === 'granted') {
        useOnboardingStore.getState().setPermissionPrompt(null);
        void remindNewOccasion(prompt);
        return;
      }
      setIsVisible(true);
    });
    return () => {
      isActive = false;
    };
  }, [prompt, refresh]);

  // Đổi sang hồ sơ khác thì bỏ lời nhắc đang chờ của hồ sơ cũ.
  useEffect(() => {
    if (storedPrompt && storedPrompt.dbName !== dbName) {
      useOnboardingStore.getState().setPermissionPrompt(null);
    }
  }, [storedPrompt, dbName]);

  const enable = useCallback(async () => {
    setIsRequesting(true);
    const next = await request();
    if (next.status === 'granted' && prompt) await remindNewOccasion(prompt);
    setIsRequesting(false);
    close();
  }, [prompt, request, close]);

  return {
    // Không còn lời nhắc của hồ sơ hiện tại thì không hiện bảng.
    isVisible: isVisible && prompt !== null,
    eventTitle: prompt?.eventTitle ?? '',
    permission,
    isRequesting,
    enable,
    openSettings,
    close,
  };
}
