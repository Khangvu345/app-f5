import { useEffect, useState } from 'react';

import { NotificationPermissionSheet } from '@/features/notifications/components/NotificationPermissionSheet';
import {
  readLocalAccountSettings,
  saveLocalAccountSettings,
} from '@/services/storage/local-storage';
import { useAuthStore } from '@/store/auth.store';

import { usePermissionPrompt } from '../hooks/usePermissionPrompt';

/** SCR-01d: hiện trên Trang chủ ngay sau khi hoàn tất onboarding. */
export function OnboardingPermissionPrompt() {
  const prompt = usePermissionPrompt();
  const profile = useAuthStore((state) => state.profile);
  // Mọi trạng thái chưa đăng nhập (khách, khóa, lỗi) đều dùng copy nhắc của khách.
  const isGuest = useAuthStore((state) => state.status !== 'authenticated');
  // Mặc định ẩn nội dung thông báo cho tới khi đọc được cài đặt của hồ sơ.
  const [isPrivate, setPrivate] = useState(true);

  useEffect(() => {
    if (!profile || !prompt.isVisible) return;
    let isActive = true;
    readLocalAccountSettings(profile)
      .then((settings) => {
        if (isActive) setPrivate(settings.notificationPrivacy);
      })
      .catch(() => undefined);
    return () => {
      isActive = false;
    };
  }, [profile, prompt.isVisible]);

  const changePrivate = (value: boolean) => {
    if (!profile) return;
    setPrivate(value);
    saveLocalAccountSettings(profile, { notificationPrivacy: value }).catch(() =>
      setPrivate(!value),
    );
  };

  return (
    <NotificationPermissionSheet
      isGuest={isGuest}
      isVisible={prompt.isVisible}
      eventTitle={prompt.eventTitle}
      permission={prompt.permission}
      isPrivate={isPrivate}
      isRequesting={prompt.isRequesting}
      onPrivateChange={changePrivate}
      onEnable={() => void prompt.enable()}
      onOpenSettings={() => void prompt.openSettings()}
      onDismiss={prompt.close}
    />
  );
}
