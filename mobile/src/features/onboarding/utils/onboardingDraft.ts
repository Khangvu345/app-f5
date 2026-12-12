import type { EventDraft } from '@/features/events/types/events.types';
import { validateEventDraft } from '@/features/events/utils/eventDraft';
import type { RecipientFormValues } from '@/features/recipients/types/recipients.types';
import { validateForm } from '@/features/recipients/utils/recipientForm';

import type {
  FirstRecipient,
  OccasionChoice,
  OccasionErrors,
  OccasionFields,
} from '../types/onboarding.types';

export const OCCASION_OPTIONS: readonly { value: OccasionChoice; label: string }[] = [
  { value: 'BIRTHDAY', label: 'Sinh nhật' },
  { value: 'ANNIVERSARY', label: 'Kỷ niệm' },
  { value: 'HOLIDAY', label: 'Ngày lễ' },
  { value: 'CUSTOM', label: 'Khác' },
];

/** Tiêu đề hiện trên bảng xin quyền khi người dùng bỏ qua bước thêm dịp. */
export const GENERIC_PROMPT_TITLE = 'các dịp quan trọng';

export const EMPTY_OCCASION: OccasionFields = {
  occasion: 'BIRTHDAY',
  day: '',
  month: '',
  year: '',
  isYearUnknown: true,
  calendarType: 'SOLAR',
};

/** Trả về lỗi của ô tên (dùng chung quy tắc với form người nhận), hoặc `null` nếu hợp lệ. */
export function validateRecipientName(name: string): string | null {
  return validateForm(toRecipientValues({ name, relationship: null })).name ?? null;
}

export function toRecipientValues(recipient: FirstRecipient): RecipientFormValues {
  return {
    name: recipient.name.trim(),
    relationship: recipient.relationship ?? 'OTHER',
    ageGroup: null,
    birthDay: '',
    birthMonth: '',
    birthYear: '',
    likes: [],
    avoids: [],
    notes: '',
  };
}

export function occasionTitle(occasion: OccasionChoice, recipientName: string): string {
  const name = recipientName.trim();
  if (occasion === 'BIRTHDAY') return `Sinh nhật ${name}`;
  if (occasion === 'ANNIVERSARY') return `Kỷ niệm · ${name}`;
  if (occasion === 'HOLIDAY') return `Ngày lễ · ${name}`;
  return `Ngày đặc biệt · ${name}`;
}

function toNumber(text: string): number {
  const trimmed = text.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
}

/** Dựng sự kiện lặp hằng năm cho người nhận vừa tạo. */
export function buildEventDraft(
  fields: OccasionFields,
  recipientId: string,
  recipientName: string,
): EventDraft {
  return {
    title: occasionTitle(fields.occasion, recipientName),
    eventType: fields.occasion,
    recipientIds: [recipientId],
    primaryRecipientId: recipientId,
    calendarType: fields.calendarType,
    day: toNumber(fields.day),
    month: toNumber(fields.month),
    year: fields.isYearUnknown || fields.year.trim() === '' ? null : toNumber(fields.year),
    isLeapMonth: false,
    isRecurring: true,
    leapDayPolicy: 'FEB28',
    endDate: null,
    defaultBudget: null,
    notes: '',
  };
}

/** Kiểm tra bước 2 trước khi lưu, để không tạo người nhận rồi mới báo lỗi ngày. */
export function validateOccasion(fields: OccasionFields, recipientName: string): OccasionErrors {
  if (fields.day.trim() === '' || fields.month.trim() === '') {
    return { date: 'Hãy nhập ngày và tháng.' };
  }
  const errors = validateEventDraft(buildEventDraft(fields, 'pending', recipientName));
  const result: OccasionErrors = {};
  if (errors.date) result.date = errors.date;
  if (errors.year) result.year = errors.year;
  return result;
}
