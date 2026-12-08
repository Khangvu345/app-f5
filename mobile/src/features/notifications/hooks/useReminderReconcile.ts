import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

import { listReminderProfiles, reconcileReminders } from '@/services/storage/local-storage';
import { useAuthStore } from '@/store/auth.store';

import { configureNotificationHandler, notificationScheduler } from '../api/notification.scheduler';
import { refreshProfileReminders } from '../api/reminders.api';

/**
 * Gắn một lần ở layout gốc sau khi có hồ sơ: bật handler hiển thị thông báo foreground, đặt lại các lịch
 * nhắc còn dang dở (`reconcileReminders`) và hoàn tất các lần hủy lịch chưa xác nhận.
 */
export function useReminderReconcile(): void {
  const profile = useAuthStore((state) => state.profile);
  const restoredOtherProfiles = useRef(false);

  useEffect(() => {
    configureNotificationHandler();
  }, []);

  useEffect(() => {
    if (!profile) return;
    const refresh = async () => {
      await reconcileReminders(notificationScheduler).catch(() => undefined);
      await refreshProfileReminders(profile).catch(() => undefined);
      if (Platform.OS !== 'android' || restoredOtherProfiles.current) return;

      // Android can clear alarms for every profile when the app is force-stopped.
      const profiles = await listReminderProfiles();
      if (restoredOtherProfiles.current) return;
      restoredOtherProfiles.current = true;
      for (const other of profiles) {
        if (other.dbName !== profile.dbName) {
          await refreshProfileReminders(other).catch(() => undefined);
        }
      }
    };
    const run = () => void refresh().catch(() => undefined);
    run();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });
    return () => subscription.remove();
  }, [profile]);
}
