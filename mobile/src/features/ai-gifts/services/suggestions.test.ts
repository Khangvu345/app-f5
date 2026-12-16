import type { RecipientDetail } from '@/features/recipients/types/recipients.types';

import { buildCriteria, initialDraft } from './suggestions';

jest.mock('@/services/api/client', () => ({ apiClient: { post: jest.fn() } }));

const person: RecipientDetail = {
  id: '9007199254740993',
  name: 'Tên riêng',
  notes: 'Ghi chú riêng',
  age: null,
  birthDay: 12,
  birthMonth: 3,
  birthYear: null,
  relationship: 'FRIEND',
  ageGroup: null,
  likes: ['Đọc sách', 'Trà'],
  avoids: ['trà'],
  occupations: ['Giáo viên'],
  nextOccasion: null,
};
const form = { ...initialDraft(person), occasion: 'Sinh nhật', maximum: '500.000' };
it('F01 chặn thiếu hồ sơ, dịp và giới hạn trên', () => {
  expect(() => buildCriteria(null, form)).toThrow();
  expect(() => buildCriteria(person, { ...form, occasion: ' ' })).toThrow();
  for (const maximum of ['', '0', '-1', '3.5', '000.0', '9007199254740993']) {
    expect(() => buildCriteria(person, { ...form, maximum })).toThrow();
  }
  for (const minimum of ['500001', '-5', 'a']) {
    expect(() => buildCriteria(person, { ...form, minimum })).toThrow();
  }
});
it('F02 và G16 chỉ gửi tiêu chí cho phép, không gửi ngày sinh, tên, ID và ghi chú riêng', () => {
  const search = buildCriteria(person, form);
  expect(search).toEqual({
    occasion: 'Sinh nhật',
    budgetMin: 0,
    budgetMax: 500000,
    interests: ['Đọc sách'],
    occupations: ['Giáo viên'],
    avoid: ['trà'],
    relationship: 'Bạn bè',
  });
});
it('G17 giữ nguyên hồ sơ khi bỏ chip, chấp nhận hai biên trùng nhau', () => {
  const edited = { ...form, minimum: '500000', interests: [], instruction: '  Nhỏ gọn  ' };
  expect(buildCriteria({ ...person, age: 25 }, edited)).toMatchObject({
    age: 25,
    budgetMin: 500000,
    budgetMax: 500000,
    interests: [],
    additionalInstruction: 'Nhỏ gọn',
  });
  expect(initialDraft(person).interests).toEqual(['Đọc sách', 'Trà']);
});
