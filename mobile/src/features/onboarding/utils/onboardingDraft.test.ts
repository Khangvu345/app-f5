import {
  buildEventDraft,
  EMPTY_OCCASION,
  EMPTY_RECIPIENT,
  isBirthComplete,
  occasionTitle,
  toRecipientValues,
  validateOccasion,
  validateRecipientStep,
} from './onboardingDraft';

const FULL_RECIPIENT = {
  ...EMPTY_RECIPIENT,
  name: '  Mẹ  ',
  relationship: 'FAMILY' as const,
  birthDay: '3',
  birthMonth: '11',
  birthYear: '1980',
};

describe('validateRecipientStep', () => {
  test('requires only a name on step 1', () => {
    expect(validateRecipientStep(EMPTY_RECIPIENT)).toEqual({
      name: 'Hãy nhập tên hoặc cách gọi.',
    });
  });

  test('accepts a name without a birth date', () => {
    expect(validateRecipientStep({ ...EMPTY_RECIPIENT, name: 'Mẹ' })).toEqual({});
  });
});

describe('isBirthComplete', () => {
  test('needs day, month and year together', () => {
    expect(isBirthComplete(FULL_RECIPIENT)).toBe(true);
    expect(isBirthComplete({ ...FULL_RECIPIENT, birthYear: '' })).toBe(false);
    expect(isBirthComplete(EMPTY_RECIPIENT)).toBe(false);
  });
});

describe('toRecipientValues', () => {
  test('keeps the trimmed name and the birth date typed on step 1', () => {
    expect(toRecipientValues(FULL_RECIPIENT)).toMatchObject({
      name: 'Mẹ',
      relationship: 'FAMILY',
      birthDay: '3',
      birthMonth: '11',
      birthYear: '1980',
    });
  });

  test('stores an unanswered relationship as "Khác"', () => {
    expect(toRecipientValues({ ...FULL_RECIPIENT, relationship: null }).relationship).toBe('OTHER');
  });
});

describe('buildEventDraft', () => {
  test('builds an annual event for the recipient that was just saved', () => {
    const draft = buildEventDraft({ ...EMPTY_OCCASION, day: '03', month: '11' }, '7', 'Mẹ');
    expect(draft).toMatchObject({
      title: 'Sinh nhật Mẹ',
      recipientIds: ['7'],
      primaryRecipientId: '7',
      day: 3,
      month: 11,
      year: null,
      isRecurring: true,
    });
  });

  test('keeps the year when the user knows it', () => {
    const fields = { ...EMPTY_OCCASION, day: '3', month: '11', year: '1970', isYearUnknown: false };
    expect(buildEventDraft(fields, '7', 'Mẹ').year).toBe(1970);
  });
});

describe('occasionTitle', () => {
  test('uses a title that fits each occasion', () => {
    expect(occasionTitle('BIRTHDAY', 'Mẹ')).toBe('Sinh nhật Mẹ');
    expect(occasionTitle('ANNIVERSARY', 'Mẹ')).toBe('Kỷ niệm · Mẹ');
    expect(occasionTitle('HOLIDAY', 'Mẹ')).toBe('Ngày lễ · Mẹ');
    expect(occasionTitle('CUSTOM', 'Mẹ')).toBe('Ngày đặc biệt · Mẹ');
  });
});

describe('validateOccasion', () => {
  test('asks for day and month first', () => {
    expect(validateOccasion(EMPTY_OCCASION, 'Mẹ')).toEqual({ date: 'Hãy nhập ngày và tháng.' });
  });

  test('rejects a date that does not exist', () => {
    const errors = validateOccasion({ ...EMPTY_OCCASION, day: '31', month: '2' }, 'Mẹ');
    expect(errors.date).toBeTruthy();
  });

  test('rejects an invalid year when the year is kept', () => {
    const fields = { ...EMPTY_OCCASION, day: '3', month: '11', year: '0', isYearUnknown: false };
    expect(validateOccasion(fields, 'Mẹ').year).toBe('Năm không hợp lệ');
  });

  test('accepts a valid occasion without a year', () => {
    expect(validateOccasion({ ...EMPTY_OCCASION, day: '3', month: '11' }, 'Mẹ')).toEqual({});
  });
});
