import { createEvent } from '@/features/events/api/events.api';
import {
  getReminderTrialRemaining,
  saveReminderRules,
} from '@/features/notifications/api/reminders.api';
import { DEFAULT_REMINDER_TIME, REMINDER_DAYS } from '@/features/notifications/utils/reminderTime';
import { createRecipientRecord } from '@/features/recipients/api/recipients.api';
import { queryFirst } from '@/services/storage/local-db';
import { readLocalAccountSettings } from '@/services/storage/local-storage';
import type { LocalProfile } from '@/types/local-storage';

import type {
  FirstRecipient,
  OccasionFields,
  OnboardingOperations,
  OnboardingSaveResult,
} from '../types/onboarding.types';
import { buildEventDraft, isBirthComplete, toRecipientValues } from '../utils/onboardingDraft';

/** Hồ sơ đã có người nhận hoặc sự kiện thì không cần hiện onboarding nữa. */
export async function hasExistingData(profile: LocalProfile): Promise<boolean> {
  const row = await queryFirst<{ total: number }>(
    profile,
    `SELECT (SELECT COUNT(*) FROM recipients WHERE deleted_at IS NULL)
          + (SELECT COUNT(*) FROM events WHERE deleted_at IS NULL) AS total`,
  );
  return (row?.total ?? 0) > 0;
}

/**
 * Lưu kết quả onboarding vào SQLite: tạo người nhận đầu tiên, rồi (nếu có) tạo dịp lặp hằng năm.
 *
 * Hai bản ghi được tạo bằng hai thao tác riêng, nên lỗi ở bước dịp không được làm mất người nhận:
 * - `onRecipientSaved` được gọi ngay khi người nhận đã commit, trước khi tạo dịp.
 * - Khi thử lại, `operations.savedRecipientId` (nếu có) được dùng lại, không tạo người nhận mới.
 * - Mỗi thao tác có `operationId` cố định, nên thử lại không trừ thêm lượt dùng thử.
 *
 * Lịch nhắc được lưu sau, khi người dùng bật thông báo (xem saveDefaultReminders).
 */
export async function saveOnboarding(
  profile: LocalProfile,
  recipient: FirstRecipient,
  occasion: OccasionFields | null,
  operations: OnboardingOperations,
  onRecipientSaved: (recipientId: string) => void,
): Promise<OnboardingSaveResult> {
  if (operations.savedRecipientId === null && !isBirthComplete(recipient)) {
    // Theo #11 không tạo hồ sơ thật khi thiếu ngày sinh; caller sẽ giữ nháp.
    return { status: 'needs-birth' };
  }

  let recipientId = operations.savedRecipientId;
  if (recipientId === null) {
    const created = await createRecipientRecord(
      profile,
      toRecipientValues(recipient),
      operations.recipientOperationId,
    );
    if (created.status === 'limit-reached') return { status: 'limit-reached', recipientId: null };
    if (!created.localId) throw new Error('Không xác định được người nhận vừa tạo');
    recipientId = created.localId;
    onRecipientSaved(recipientId);
  }

  if (!occasion) {
    return { status: 'saved', recipientId, eventTitle: null, eventId: null };
  }

  const draft = buildEventDraft(occasion, recipientId, recipient.name);
  const result = await createEvent(profile, draft, operations.eventOperationId);
  if (result.status === 'limit-reached') return { status: 'limit-reached', recipientId };
  return { status: 'saved', recipientId, eventTitle: draft.title, eventId: result.eventId };
}

/**
 * Đặt lịch nhắc mặc định cho dịp vừa tạo, giống màn Cài nhắc nhở: tài khoản nhắc 14, 7, 3, 1 ngày
 * và đúng ngày; khách dùng thử chỉ nhắc đúng ngày để không tốn nhiều lượt.
 */
export async function saveDefaultReminders(profile: LocalProfile, eventId: string): Promise<void> {
  const remaining = await getReminderTrialRemaining(profile);
  const days = remaining === null ? REMINDER_DAYS : REMINDER_DAYS.filter((day) => day === 0);
  const rules = days
    .slice(0, remaining ?? days.length)
    .map((daysBefore) => ({ daysBefore, reminderTime: DEFAULT_REMINDER_TIME, isEnabled: true }));
  if (rules.length === 0) return;
  const settings = await readLocalAccountSettings(profile);
  await saveReminderRules(profile, eventId, rules, { isPrivate: settings.notificationPrivacy });
}
