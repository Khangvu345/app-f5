import { useEffect } from 'react';

import { NotificationPermissionSheet } from '@/features/notifications/components/NotificationPermissionSheet';
import { useNotificationPrefsStore } from '@/features/notifications/store/notification-prefs.store';

import { usePermissionPrompt } from '../hooks/usePermissionPrompt';

/** SCR-01d: hiện trên Trang chủ ngay sau khi hoàn tất onboarding. */
export function OnboardingPermissionPrompt() {
  const prompt = usePermissionPrompt();
  const isPrivate = useNotificationPrefsStore((state) => state.isPrivate);

  useEffect(() => {
    void useNotificationPrefsStore.getState().load();
  }, []);

  return (
    <NotificationPermissionSheet
      isVisible={prompt.isVisible}
      eventTitle={prompt.eventTitle}
      permission={prompt.permission}
      isPrivate={isPrivate}
      isRequesting={prompt.isRequesting}
      onPrivateChange={(value) => void useNotificationPrefsStore.getState().setPrivate(value)}
      onEnable={() => void prompt.enable()}
      onOpenSettings={() => {
        void prompt.openSettings();
        prompt.close();
      }}
      onDismiss={prompt.close}
    />
  );
}
