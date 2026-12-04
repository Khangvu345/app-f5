import type { LocalStatement } from '@/types/local-storage';

import type { RecipientFormValues } from '../types/recipients.types';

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

function parseInteger(text: string): number | null {
  const trimmed = text.trim();
  return /^[0-9]+$/.test(trimmed) ? Number(trimmed) : null;
}

/** Phân tích cả dữ liệu v2 chỉ có năm hoặc chỉ có ngày/tháng. */
export function parseBirth(
  dayText: string,
  monthText: string,
  yearText: string,
): { parts: BirthParts; error: string | null } {
  const empty: BirthParts = { day: null, month: null, year: null };
  const day = parseInteger(dayText);
  const month = parseInteger(monthText);
  const year = parseInteger(yearText);
  if (
    (dayText.trim() && day === null) ||
    (monthText.trim() && month === null) ||
    (yearText.trim() && year === null)
  ) {
    return { parts: empty, error: 'Ngày sinh chỉ gồm chữ số.' };
  }
  if (year !== null && (year < 1 || year > 9999)) {
    return { parts: empty, error: 'Năm sinh không hợp lệ.' };
  }
  if (day === null && month === null) return { parts: { day, month, year }, error: null };
  if (day === null || month === null) {
    return { parts: empty, error: 'Hãy nhập cả ngày và tháng sinh.' };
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

export function changesKnownBirth(previous: BirthParts, next: BirthParts): boolean {
  return (
    (previous.day !== null && previous.day !== next.day) ||
    (previous.month !== null && previous.month !== next.month) ||
    (previous.year !== null && previous.year !== next.year)
  );
}

export function validateForm(values: RecipientFormValues, previous?: BirthParts): FormErrors {
  const errors: FormErrors = {};
  const name = values.name.trim();
  if (!name) errors.name = 'Hãy nhập tên hoặc cách gọi.';
  else if (name.length > NAME_MAX) errors.name = `Tên tối đa ${NAME_MAX} ký tự.`;
  const { parts, error } = parseBirth(values.birthDay, values.birthMonth, values.birthYear);
  if (error) errors.birth = error;
  else if (!previous && (parts.day === null || parts.month === null || parts.year === null)) {
    errors.birth = 'Hãy nhập đủ ngày, tháng và năm sinh.';
  } else if (
    previous &&
    ((previous.day !== null && parts.day === null) ||
      (previous.month !== null && parts.month === null) ||
      (previous.year !== null && parts.year === null))
  ) {
    errors.birth = 'Hãy giữ các phần ngày sinh đã biết.';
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
  const errors = validateForm(values);
  if (hasErrors(errors)) throw new Error(Object.values(errors)[0]);
  const { parts } = parseBirth(values.birthDay, values.birthMonth, values.birthYear);
  const notes = values.notes.trim();
  const statements: LocalStatement[] = [
    {
      sql: 'INSERT INTO profile.recipients (name, relationship, age_group, birth_day, birth_month, birth_year, notes, gender) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      params: [
        values.name.trim(),
        values.relationship,
        values.ageGroup,
        parts.day,
        parts.month,
        parts.year,
        notes ? notes : null,
        values.gender?.trim() || null,
      ],
    },
  ];
  for (const value of normalizeTags(values.likes)) {
    statements.push({ sql: INSERT_PREFERENCE, params: [PREFERENCE_CATEGORY, value, 'LIKE'] });
  }
  for (const value of normalizeTags(values.avoids)) {
    statements.push({ sql: INSERT_PREFERENCE, params: [PREFERENCE_CATEGORY, value, 'AVOID'] });
  }
  for (const occupation of normalizeTags(values.occupations ?? [])) {
    statements.push({
      sql: 'INSERT INTO profile.recipient_occupations (recipient_id, value) VALUES ((SELECT MAX(local_id) FROM profile.recipients), ?)',
      params: [occupation],
    });
  }
  return statements;
}
