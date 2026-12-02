import type { LocalStatement } from '@/types/local-storage';

import type { RecipientFormValues } from '../types/recipients.types';

import { ageFromBirth } from './recipientDates';

export const NAME_MAX = 150;
export const NOTES_MAX = 500;
export const PREFERENCE_MAX = 200;
/** Danh mục cố định cho sở thích/điều cần tránh do người dùng nhập tay. */
export const PREFERENCE_CATEGORY = 'general';

export interface FormErrors {
  name?: string;
  birth?: string;
  notes?: string;
}

export interface BirthParts {
  day: number | null;
  month: number | null;
  year: number | null;
}

export function hasCompleteBirth(parts: BirthParts): boolean {
  return parts.day !== null && parts.month !== null && parts.year !== null;
}

export function hasChangedKnownBirth(before: BirthParts, after: BirthParts): boolean {
  return (['day', 'month', 'year'] as const).some(
    (key) => before[key] !== null && before[key] !== after[key],
  );
}

export function sameBirth(first: BirthParts, second: BirthParts): boolean {
  return first.day === second.day && first.month === second.month && first.year === second.year;
}

function parseInteger(text: string): number | null {
  const trimmed = text.trim();
  return /^[0-9]+$/.test(trimmed) ? Number(trimmed) : null;
}

/** Đọc dữ liệu cũ, kể cả khi thiếu ngày sinh hoặc chỉ có năm. */
export function parseBirth(
  dayText: string,
  monthText: string,
  yearText: string,
): { parts: BirthParts; error: string | null } {
  const empty: BirthParts = { day: null, month: null, year: null };
  const hasDay = Boolean(dayText.trim());
  const hasMonth = Boolean(monthText.trim());
  const hasYear = Boolean(yearText.trim());
  if (hasDay !== hasMonth) {
    return { parts: empty, error: 'Hãy nhập cả ngày và tháng sinh.' };
  }
  const year = parseInteger(yearText);
  if (hasYear && year === null) {
    return { parts: empty, error: 'Ngày sinh chỉ gồm chữ số.' };
  }
  if (year !== null && (year < 1 || year > 9999)) {
    return { parts: empty, error: 'Năm sinh không hợp lệ.' };
  }
  if (!hasDay) return { parts: { day: null, month: null, year }, error: null };
  const day = parseInteger(dayText);
  const month = parseInteger(monthText);
  if (day === null || month === null) {
    return { parts: empty, error: 'Ngày sinh chỉ gồm chữ số.' };
  }
  const probeYear = year ?? 2000;
  const probe = new Date(Date.UTC(2000, month - 1, day));
  probe.setUTCFullYear(probeYear, month - 1, day);
  const isValid =
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    probe.getUTCFullYear() === probeYear &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day;
  if (!isValid) return { parts: empty, error: 'Ngày sinh không tồn tại.' };
  return { parts: { day, month, year }, error: null };
}

export function validateForm(values: RecipientFormValues, originalBirth?: BirthParts): FormErrors {
  const errors: FormErrors = {};
  const name = values.name.trim();
  if (!name) errors.name = 'Hãy nhập tên hoặc cách gọi.';
  else if (name.length > NAME_MAX) errors.name = `Tên tối đa ${NAME_MAX} ký tự.`;
  const { parts, error } = parseBirth(values.birthDay, values.birthMonth, values.birthYear);
  if (error) errors.birth = error;
  else if ((!originalBirth || hasCompleteBirth(originalBirth)) && !hasCompleteBirth(parts)) {
    errors.birth = 'Hãy nhập đủ ngày, tháng và năm sinh.';
  } else if (
    originalBirth &&
    (['day', 'month', 'year'] as const).some(
      (key) => originalBirth[key] !== null && parts[key] === null,
    )
  ) {
    errors.birth = 'Hãy giữ lại các phần đã biết của ngày sinh.';
  } else if (
    (!originalBirth || !sameBirth(originalBirth, parts)) &&
    hasCompleteBirth(parts) &&
    ageFromBirth(parts.day, parts.month, parts.year) === null
  ) {
    errors.birth = 'Ngày sinh không thể ở tương lai.';
  }
  if (values.notes.length > NOTES_MAX) errors.notes = `Ghi chú tối đa ${NOTES_MAX} ký tự.`;
  return errors;
}

export function hasErrors(errors: FormErrors): boolean {
  return Object.keys(errors).length > 0;
}

/** Bỏ mục trống, cắt khoảng trắng và loại trùng (không phân biệt hoa thường). */
export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const tag of tags) {
    const value = tag.trim();
    const key = value.toLowerCase();
    if (!value || value.length > PREFERENCE_MAX || seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

const INSERT_PREFERENCE =
  'INSERT INTO profile.recipient_preferences (recipient_id, category, value, polarity) VALUES ((SELECT MAX(local_id) FROM profile.recipients), ?, ?, ?)';

/**
 * Câu lệnh cho `guardedCreate`: câu đầu tạo người nhận, các câu sau gắn sở thích vào người vừa tạo.
 * Mọi câu lệnh đều bắt đầu bằng `INSERT INTO profile.`.
 */
export function buildCreateStatements(values: RecipientFormValues): LocalStatement[] {
  const { parts } = parseBirth(values.birthDay, values.birthMonth, values.birthYear);
  const notes = values.notes.trim();
  const statements: LocalStatement[] = [
    {
      sql: 'INSERT INTO profile.recipients (name, relationship, gender, age_group, birth_day, birth_month, birth_year, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      params: [
        values.name.trim(),
        values.relationship,
        values.gender ?? null,
        values.ageGroup,
        parts.day,
        parts.month,
        parts.year,
        notes ? notes : null,
      ],
    },
  ];
  for (const value of normalizeTags(values.likes)) {
    statements.push({ sql: INSERT_PREFERENCE, params: [PREFERENCE_CATEGORY, value, 'LIKE'] });
  }
  for (const value of normalizeTags(values.avoids)) {
    statements.push({ sql: INSERT_PREFERENCE, params: [PREFERENCE_CATEGORY, value, 'AVOID'] });
  }
  for (const value of normalizeTags(values.occupations ?? [])) {
    statements.push({
      sql: 'INSERT INTO profile.recipient_occupations (recipient_id, value) VALUES ((SELECT MAX(local_id) FROM profile.recipients), ?)',
      params: [value],
    });
  }
  return statements;
}
