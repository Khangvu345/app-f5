import { createEvent } from '@/features/events/api/events.api';
import {
  getReminderTrialRemaining,
  saveReminderRules,
} from '@/features/notifications/api/reminders.api';
import { DEFAULT_REMINDER_TIME, REMINDER_DAYS } from '@/features/notifications/utils/reminderTime';
import { createRecipient } from '@/features/recipients/api/recipients.api';
import { queryFirst } from '@/services/storage/local-db';
import { readLocalAccountSettings } from '@/services/storage/local-storage';
import type { LocalProfile } from '@/types/local-storage';

import type {
  FirstRecipient,
  OccasionFields,
  OnboardingSaveResult,
} from '../types/onboarding.types';
import { buildEventDraft, toRecipientValues } from '../utils/onboardingDraft';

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
 * Lưu kết quả onboarding vào SQLite: tạo người nhận đầu tiên, rồi (nếu có) tạo dịp lặp hằng năm
 * Lịch nhắc được lưu sau, khi người dùng bật thông báo (xem saveDefaultReminders).
 */
export async function saveOnboarding(
  profile: LocalProfile,
  recipient: FirstRecipient,
  occasion: OccasionFields | null,
): Promise<OnboardingSaveResult> {
  const outcome = await createRecipient(profile, toRecipientValues(recipient));
  if (outcome === 'limit-reached') return { status: 'limit-reached' };
  if (!occasion) return { status: 'saved', eventTitle: null, eventId: null };

  const created = await queryFirst<{ id: string | null }>(
    profile,
    'SELECT CAST(MAX(local_id) AS TEXT) AS id FROM recipients WHERE deleted_at IS NULL',
  );
  if (!created?.id) throw new Error('Không tìm thấy người nhận vừa tạo');

  const draft = buildEventDraft(occasion, created.id, recipient.name);
  const result = await createEvent(profile, draft);
  if (result.status === 'limit-reached') return { status: 'limit-reached' };
  return { status: 'saved', eventTitle: draft.title, eventId: result.eventId };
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
