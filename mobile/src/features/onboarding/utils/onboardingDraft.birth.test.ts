import type { OccasionFields } from '../types/onboarding.types';

import {
  allowsBirthWithoutYear,
  birthForRecipient,
  canSaveRecipient,
  occasionFollowingBirth,
} from './onboardingDraft';

const BIRTHDAY: OccasionFields = {
  occasion: 'BIRTHDAY',
  day: '3',
  month: '11',
  year: '',
  isYearUnknown: true,
  calendarType: 'SOLAR',
};

describe('không nhớ năm sinh', () => {
  test('chỉ áp dụng cho Sinh nhật dương lịch khi chọn không nhớ năm', () => {
    expect(allowsBirthWithoutYear(BIRTHDAY)).toBe(true);
    expect(allowsBirthWithoutYear({ ...BIRTHDAY, isYearUnknown: false })).toBe(false);
    expect(allowsBirthWithoutYear({ ...BIRTHDAY, calendarType: 'LUNAR' })).toBe(false);
    expect(allowsBirthWithoutYear({ ...BIRTHDAY, occasion: 'HOLIDAY' })).toBe(false);
    expect(allowsBirthWithoutYear(null)).toBe(false);
  });

  test('lấy ngày và tháng, không tự điền năm', () => {
    expect(birthForRecipient(BIRTHDAY, 'Mẹ')).toEqual({
      birthDay: '3',
      birthMonth: '11',
      birthYear: '',
    });
  });

  test('ngày không hợp lệ thì không lấy làm ngày sinh', () => {
    expect(birthForRecipient({ ...BIRTHDAY, day: '31', month: '2' }, 'Mẹ')).toEqual({
      birthDay: '',
      birthMonth: '',
      birthYear: '',
    });
  });

  test('có thể lưu người nhận khi có ngày và tháng, và không có dịp thì không', () => {
    const recipient = {
      name: 'Mẹ',
      relationship: null,
      birthDay: '3',
      birthMonth: '11',
      birthYear: '',
    };
    expect(canSaveRecipient(recipient, BIRTHDAY)).toBe(true);
    expect(canSaveRecipient(recipient, null)).toBe(false);
    expect(canSaveRecipient({ ...recipient, birthMonth: '' }, BIRTHDAY)).toBe(false);
  });
});

describe('dịp theo ngày sinh', () => {
  test('sửa 10/05 thành 11/05/2000 thì dịp cũng là 11/05/2000', () => {
    const occasion = { ...BIRTHDAY, day: '10', month: '5', isYearUnknown: true };
    expect(
      occasionFollowingBirth(occasion, { birthDay: '11', birthMonth: '5', birthYear: '2000' }),
    ).toMatchObject({ day: '11', month: '5', year: '2000', isYearUnknown: false });
  });

  test('ngày sinh trống thì giữ nguyên dịp', () => {
    expect(
      occasionFollowingBirth(BIRTHDAY, { birthDay: '', birthMonth: '', birthYear: '' }),
    ).toEqual(BIRTHDAY);
  });

  test('dịp không phải Sinh nhật dương lịch thì giữ nguyên', () => {
    const holiday = { ...BIRTHDAY, occasion: 'HOLIDAY' as const, day: '2', month: '9' };
    expect(
      occasionFollowingBirth(holiday, { birthDay: '11', birthMonth: '5', birthYear: '2000' }),
    ).toEqual(holiday);
  });
});
