import { useEffect } from 'react';
import { AppState } from 'react-native';

import { reconcileReminders } from '@/services/storage/local-storage';
import { useAuthStore } from '@/store/auth.store';

import { configureNotificationHandler, notificationScheduler } from '../api/notification.scheduler';
import { refreshProfileReminders } from '../api/reminders.api';

/**
 * Gắn một lần ở layout gốc sau khi có hồ sơ: bật handler hiển thị thông báo foreground, đặt lại các lịch
 * nhắc còn dang dở (`reconcileReminders`) và hoàn tất các lần hủy lịch chưa xác nhận.
 */
export function useReminderReconcile(): void {
  const profile = useAuthStore((state) => state.profile);

  useEffect(() => {
    configureNotificationHandler();
  }, []);

  useEffect(() => {
    if (!profile) return;
    const refresh = () => {
      void reconcileReminders(notificationScheduler)
        .catch(() => undefined)
        .then(() => refreshProfileReminders(profile))
        .catch(() => {
          // Dữ liệu chờ được lưu để thử lại khi app hoạt động trở lại.
        });
    };
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [profile]);
}
