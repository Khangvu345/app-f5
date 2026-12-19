import { createEvent } from '@/features/events/api/events.api';
import { validateEventDraft } from '@/features/events/utils/eventDraft';
import {
  getReminderTrialRemaining,
  saveReminderRules,
} from '@/features/notifications/api/reminders.api';
import { DEFAULT_REMINDER_TIME, REMINDER_DAYS } from '@/features/notifications/utils/reminderTime';
import { createRecipientRecord } from '@/features/recipients/api/recipients.api';
import { hasErrors } from '@/features/recipients/utils/recipientForm';
import { newOperationId, queryFirst } from '@/services/storage/local-db';
import { readLocalAccountSettings } from '@/services/storage/local-storage';
import {
  clearOnboardingDraft,
  saveOnboardingDraft,
  type OnboardingDraft,
} from '@/services/storage/onboarding-draft-storage';
import type { LocalProfile } from '@/types/local-storage';

import type {
  FirstRecipient,
  OccasionFields,
  OnboardingOperations,
  OnboardingSaveResult,
} from '../types/onboarding.types';
import {
  buildEventDraft,
  canSaveRecipient,
  isBirthComplete,
  knownBirthFromOccasion,
  occasionFollowingBirth,
  toRecipientValues,
  type BirthFields,
} from '../utils/onboardingDraft';

/** Thông báo khi dịp không hợp lệ, kiểm tra trước khi tạo người nhận để không tạo dở dang. */
function occasionProblem(occasion: OccasionFields, recipientName: string): string | null {
  const errors = validateEventDraft(buildEventDraft(occasion, 'pending', recipientName));
  if (!hasErrors(errors)) return null;
  if (errors.title) {
    return 'Tên quá dài nên tiêu đề dịp vượt 150 ký tự. Hãy rút ngắn tên rồi lưu lại.';
  }
  return Object.values(errors).find((message) => !!message) ?? 'Dịp chưa hợp lệ.';
}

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
  onRecipientSaved: (recipientId: string) => void | Promise<void>,
): Promise<OnboardingSaveResult> {
  if (operations.savedRecipientId === null && !canSaveRecipient(recipient, occasion)) {
    // Theo #11 không tạo hồ sơ thật khi thiếu ngày sinh; caller sẽ giữ nháp.
    return { status: 'needs-birth' };
  }
  if (occasion) {
    // Kiểm tra dịp trước khi tạo người nhận, để lỗi dịp không để lại người nhận dở dang.
    const problem = occasionProblem(occasion, recipient.name);
    if (problem) return { status: 'invalid-occasion', message: problem };
  }

  let recipientId = operations.savedRecipientId;
  if (recipientId === null) {
    const created = await createRecipientRecord(
      profile,
      toRecipientValues(recipient),
      operations.recipientOperationId,
      // Không nhớ năm sinh: chỉ có ngày và tháng, năm để trống (không tự điền).
      { yearOptional: !isBirthComplete(recipient) },
    );
    if (created.status === 'limit-reached') return { status: 'limit-reached', recipientId: null };
    if (!created.localId) throw new Error('Không xác định được người nhận vừa tạo');
    recipientId = created.localId;
    // Lưu ID trước khi tạo dịp, để nếu dịp lỗi thì lần sau chỉ thử lại bước dịp.
    await onRecipientSaved(recipientId);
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
 * Tạo nháp mới khi chưa tạo được hồ sơ thật; có sẵn mã thao tác để mọi lần thử lại dùng chung.
 * Nếu đã có đủ ngày sinh (nháp giữ vì hết lượt người nhận) thì giữ nguyên để điền sẵn cả năm.
 */
export function createDraft(
  recipient: Pick<FirstRecipient, 'name' | 'relationship'> & Partial<BirthFields>,
  occasion: OccasionFields | null,
  recipientId: string | null = null,
  operationIds?: { recipient: string; event: string },
): OnboardingDraft {
  const hasFullBirth = !!(recipient.birthDay && recipient.birthMonth && recipient.birthYear);
  const known = hasFullBirth
    ? {
        day: recipient.birthDay ?? '',
        month: recipient.birthMonth ?? '',
        year: recipient.birthYear ?? '',
      }
    : { ...knownBirthFromOccasion(occasion), year: '' };
  return {
    name: recipient.name.trim(),
    relationship: recipient.relationship,
    occasion,
    knownBirthDay: known.day,
    knownBirthMonth: known.month,
    knownBirthYear: known.year,
    recipientId,
    recipientOperationId: operationIds?.recipient ?? newOperationId('draft-recipient'),
    eventOperationId: operationIds?.event ?? newOperationId('draft-event'),
  };
}

export type DraftCompletion =
  | { status: 'saved'; recipientId: string; eventId: string | null; eventTitle: string | null }
  | { status: 'invalid-occasion'; message: string }
  /** Người nhận đã lưu nhưng hết lượt dịp: nháp giữ dịp đang chờ cùng ID người nhận. */
  | { status: 'event-limit'; recipientId: string }
  /** Hết lượt người nhận: nháp giữ nguyên. */
  | { status: 'recipient-limit' }
  /** Người nhận của dịp đang chờ đã bị xóa: nháp đã được bỏ, không tạo gì thêm. */
  | { status: 'recipient-gone' }
  | { status: 'needs-birth' };

/**
 * Hoàn thiện nháp của đúng hồ sơ: tạo người nhận (nếu chưa có) rồi tạo dịp đang chờ.
 * ID người nhận được ghi vào nháp ngay khi tạo xong; nháp chỉ bị xóa khi mọi bước đã xong.
 */
export async function completeDraft(
  profile: LocalProfile,
  draft: OnboardingDraft,
  birth: BirthFields,
): Promise<DraftCompletion> {
  // Ngày sinh đã nhập là nguồn đúng: dịp sinh nhật được đồng bộ theo cùng ngày/tháng/năm.
  const occasion = occasionFollowingBirth(draft.occasion, birth);
  if (draft.recipientId !== null) {
    // So sánh bằng chuỗi để giữ đúng ID lớn (vượt Number.MAX_SAFE_INTEGER) mà không làm tròn.
    const recipient = await queryFirst<{ id: string }>(
      profile,
      'SELECT CAST(local_id AS TEXT) AS id FROM recipients WHERE CAST(local_id AS TEXT) = ? AND deleted_at IS NULL',
      [draft.recipientId],
    );
    if (!recipient) {
      // Không thể thêm dịp cho người nhận đã xóa; bỏ nháp để thẻ nháp không kẹt mãi.
      await clearOnboardingDraft(profile);
      return { status: 'recipient-gone' };
    }
  }
  let current = { ...draft, occasion };
  const result = await saveOnboarding(
    profile,
    { name: draft.name, relationship: draft.relationship, ...birth },
    occasion,
    {
      recipientOperationId: draft.recipientOperationId,
      eventOperationId: draft.eventOperationId,
      savedRecipientId: draft.recipientId,
    },
    async (recipientId) => {
      // Chỉ cần nhớ ID khi còn dịp phải tạo tiếp; không có dịp thì nháp được xóa ngay sau đây.
      if (!occasion) return;
      current = { ...current, recipientId };
      await saveOnboardingDraft(profile, current);
    },
  );
  if (result.status === 'needs-birth') return result;
  if (result.status === 'invalid-occasion') return result;
  if (result.status === 'limit-reached') {
    return result.recipientId
      ? { status: 'event-limit', recipientId: result.recipientId }
      : { status: 'recipient-limit' };
  }
  await clearOnboardingDraft(profile);
  return {
    status: 'saved',
    recipientId: result.recipientId,
    eventId: result.eventId,
    eventTitle: result.eventTitle,
  };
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
