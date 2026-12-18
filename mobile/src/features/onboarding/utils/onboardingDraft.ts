import type { EventDraft } from '@/features/events/types/events.types';
import { validateEventDraft } from '@/features/events/utils/eventDraft';
import type { RecipientFormValues } from '@/features/recipients/types/recipients.types';
import { validateForm } from '@/features/recipients/utils/recipientForm';

import type {
  FirstRecipient,
  OccasionChoice,
  OccasionErrors,
  OccasionFields,
  RecipientErrors,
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

export const EMPTY_RECIPIENT: FirstRecipient = {
  name: '',
  relationship: null,
  birthDay: '',
  birthMonth: '',
  birthYear: '',
};

/**
 * Chuyển người nhận ở bước 1 sang dữ liệu form người nhận, dùng đúng quy tắc với màn Thêm người nhận:
 * tên và ngày sinh đủ ngày/tháng/năm là bắt buộc (#11).
 */
export function toRecipientValues(recipient: FirstRecipient): RecipientFormValues {
  return {
    name: recipient.name.trim(),
    relationship: recipient.relationship ?? 'OTHER',
    ageGroup: null,
    birthDay: recipient.birthDay.trim(),
    birthMonth: recipient.birthMonth.trim(),
    birthYear: recipient.birthYear.trim(),
    likes: [],
    avoids: [],
    notes: '',
  };
}

/** Bước 1 chỉ hỏi tên (theo thiết kế); ngày sinh được kiểm tra riêng khi lưu hồ sơ thật. */
export function validateRecipientStep(recipient: FirstRecipient): RecipientErrors {
  const errors = validateForm(toRecipientValues(recipient), true);
  return errors.name ? { name: errors.name } : {};
}

/** Đủ ngày, tháng, năm sinh theo #11 để tạo hồ sơ người nhận thật. */
export function isBirthComplete(recipient: FirstRecipient): boolean {
  return (
    recipient.birthDay.trim() !== '' &&
    recipient.birthMonth.trim() !== '' &&
    recipient.birthYear.trim() !== ''
  );
}

export interface BirthFields {
  birthDay: string;
  birthMonth: string;
  birthYear: string;
}

export const EMPTY_BIRTH: BirthFields = { birthDay: '', birthMonth: '', birthYear: '' };

/**
 * Ngày sinh lấy từ dịp ở bước 2: chỉ khi là Sinh nhật dương lịch, có đủ năm và là ngày sinh hợp lệ
 * theo #11. Dịp khác, âm lịch hoặc không rõ năm thì không dùng làm ngày sinh.
 */
export function birthFromOccasion(
  occasion: OccasionFields | null,
  recipientName: string,
): BirthFields | null {
  if (!occasion || occasion.occasion !== 'BIRTHDAY' || occasion.calendarType !== 'SOLAR') {
    return null;
  }
  if (occasion.isYearUnknown) return null;
  const birth = {
    birthDay: occasion.day.trim(),
    birthMonth: occasion.month.trim(),
    birthYear: occasion.year.trim(),
  };
  if (!birth.birthDay || !birth.birthMonth || !birth.birthYear) return null;
  const errors = validateForm(
    toRecipientValues({ name: recipientName, relationship: null, ...birth }),
    false,
  );
  return errors.birth ? null : birth;
}

/** Ngày và tháng sinh đã biết từ Sinh nhật dương lịch không rõ năm, dùng để điền sẵn khi hoàn thiện nháp. */
export function knownBirthFromOccasion(occasion: OccasionFields | null): {
  day: string;
  month: string;
} {
  if (!occasion || occasion.occasion !== 'BIRTHDAY' || occasion.calendarType !== 'SOLAR') {
    return { day: '', month: '' };
  }
  return { day: occasion.day.trim(), month: occasion.month.trim() };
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
