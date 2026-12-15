import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { newOperationId } from '@/services/storage/local-db';
import { saveOnboardingDraft } from '@/services/storage/onboarding-draft-storage';
import { useAuthStore } from '@/store/auth.store';

import { saveOnboarding } from '../api/onboarding.api';
import { useOnboardingStore } from '../store/onboarding.store';
import type { OccasionFields } from '../types/onboarding.types';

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

  const eventOperationFor = (occasion: OccasionFields): string => {
    const key = JSON.stringify(occasion);
    if (eventAttempt.current?.key !== key) {
      eventAttempt.current = { key, operationId: newOperationId('onboarding-event') };
    }
    return eventAttempt.current.operationId;
  };

  /** Hoàn tất onboarding: lưu hồ sơ thật nếu đủ thông tin, không thì giữ nháp rồi về Trang chủ. */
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
        const recipient = {
          name: store.name,
          relationship: store.relationship,
          birthDay: store.birthDay,
          birthMonth: store.birthMonth,
          birthYear: store.birthYear,
        };
        const result = await saveOnboarding(
          profile,
          recipient,
          occasion,
          {
            recipientOperationId: recipientOperationId.current,
            eventOperationId: occasion ? eventOperationFor(occasion) : '',
            savedRecipientId: store.savedRecipientId,
          },
          (recipientId) => useOnboardingStore.getState().setSavedRecipientId(recipientId),
        );
        if (result.status === 'limit-reached') {
          // Người nhận đã lưu thì hết lượt là do dịp; chưa lưu được người nhận thì do người nhận.
          setLimit(result.recipientId ? 'event' : 'recipient');
          return;
        }
        if (result.status === 'needs-birth') {
          // Thiếu ngày sinh: giữ nháp trên máy, chưa tạo hồ sơ thật.
          await saveOnboardingDraft({
            name: recipient.name.trim(),
            relationship: recipient.relationship,
            occasion,
          });
          const done = useOnboardingStore.getState();
          await done.complete();
          done.resetDraft();
          if (router.canDismiss()) router.dismissAll();
          router.replace(HOME);
          return;
        }
        const done = useOnboardingStore.getState();
        await done.complete();
        done.resetDraft();
        if (result.eventId) {
          done.setPermissionPrompt({
            eventTitle: result.eventTitle ?? '',
            eventId: result.eventId,
          });
        }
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

  /** Mở đăng nhập; onboarding chỉ được đánh dấu xong sau khi đăng nhập thành công. */
  const openLogin = useCallback(() => {
    router.push('/(auth)/login');
  }, []);

  const dismissLimit = useCallback(() => setLimit(null), []);

  return { finish, skip, openLogin, isSaving, error, limit, dismissLimit };
}
