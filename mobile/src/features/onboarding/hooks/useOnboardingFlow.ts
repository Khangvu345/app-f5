import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { newOperationId } from '@/services/storage/local-db';
import {
  clearOnboardingDraft,
  saveOnboardingDraft,
} from '@/services/storage/onboarding-draft-storage';
import { useAuthStore } from '@/store/auth.store';

import { createDraft, saveOnboarding } from '../api/onboarding.api';
import { useOnboardingStore } from '../store/onboarding.store';
import type { OccasionFields } from '../types/onboarding.types';
import { birthForRecipient } from '../utils/onboardingDraft';

const HOME = '/(app)/(tabs)';

export type TrialLimit = 'recipient' | 'event' | null;

/** Các hành động kết thúc onboarding: Hoàn tất, Bỏ qua bước này, Bỏ qua, Tôi đã có tài khoản. */
export function useOnboardingFlow() {
  const profile = useAuthStore((state) => state.profile);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Bảng giới hạn cần mở: hết lượt người nhận hoặc hết lượt dịp. */
  const [limit, setLimit] = useState<TrialLimit>(null);
  const isBusy = useRef(false);
  // Mã thao tác giữ nguyên khi thử lại, để lần lưu sau không tạo bản ghi trùng.
  const recipientOperationId = useRef(newOperationId('onboarding-recipient'));
  const eventAttempt = useRef<{ key: string; operationId: string } | null>(null);
  /** Đã ghi nháp "dịp đang chờ" trong phiên này; lưu xong thì phải xóa. */
  const hasPendingDraft = useRef(false);

  const eventOperationFor = (occasion: OccasionFields): string => {
    const key = JSON.stringify(occasion);
    if (eventAttempt.current?.key !== key) {
      eventAttempt.current = { key, operationId: newOperationId('onboarding-event') };
    }
    return eventAttempt.current.operationId;
  };

  const leave = async () => {
    const done = useOnboardingStore.getState();
    await done.complete();
    done.resetDraft();
    if (router.canDismiss()) router.dismissAll();
    router.replace(HOME);
  };

  /** Hoàn tất onboarding: lưu hồ sơ thật nếu đủ ngày sinh, không thì giữ nháp rồi về Trang chủ. */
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
      setLimit(null);
      try {
        const store = useOnboardingStore.getState();
        const name = store.name.trim();
        // Sinh nhật dương lịch thì dùng luôn ngày/tháng (và năm nếu có) làm ngày sinh, không bắt nhập lại.
        const birth = birthForRecipient(occasion, name);
        const recipient = { name, relationship: store.relationship, ...birth };
        const eventOperationId = occasion ? eventOperationFor(occasion) : '';
        const result = await saveOnboarding(
          profile,
          recipient,
          occasion,
          {
            recipientOperationId: recipientOperationId.current,
            eventOperationId,
            savedRecipientId: store.savedRecipientId,
          },
          (recipientId) => useOnboardingStore.getState().setSavedRecipientId(recipientId),
        );
        if (result.status === 'limit-reached') {
          if (result.recipientId && occasion) {
            // Người nhận đã lưu, dịp bị chặn: giữ dịp đang chờ để làm tiếp sau khi đăng nhập.
            await saveOnboardingDraft(
              profile,
              createDraft(recipient, occasion, result.recipientId, {
                recipient: recipientOperationId.current,
                event: eventOperationId,
              }),
            );
            hasPendingDraft.current = true;
          } else if (!result.recipientId) {
            // Hết lượt người nhận: giữ tên, quan hệ, ngày sinh và dịp để lưu tiếp sau khi đăng nhập.
            await saveOnboardingDraft(
              profile,
              createDraft(recipient, occasion, null, {
                recipient: recipientOperationId.current,
                event: eventOperationId || newOperationId('onboarding-event'),
              }),
            );
            hasPendingDraft.current = true;
          }
          setLimit(result.recipientId ? 'event' : 'recipient');
          return;
        }
        if (result.status === 'invalid-occasion') {
          setError(result.message);
          return;
        }
        if (result.status === 'needs-birth') {
          // Thiếu ngày sinh: giữ nháp của hồ sơ này trên máy, chưa tạo hồ sơ thật.
          await saveOnboardingDraft(profile, createDraft(recipient, occasion));
          await leave();
          return;
        }
        if (hasPendingDraft.current) {
          await clearOnboardingDraft(profile);
          hasPendingDraft.current = false;
        }
        if (result.eventId) {
          useOnboardingStore.getState().setPermissionPrompt({
            eventTitle: result.eventTitle ?? '',
            eventId: result.eventId,
            dbName: profile.dbName,
          });
        }
        await leave();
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

  /** Mở đăng nhập; onboarding chỉ được đánh dấu xong sau khi đăng nhập thành công. */
  const openLogin = useCallback(() => {
    router.push('/(auth)/login');
  }, []);

  const dismissLimit = useCallback(() => setLimit(null), []);

  return { finish, skip, openLogin, isSaving, error, limit, dismissLimit };
}
