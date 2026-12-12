import {
  buildEventDraft,
  EMPTY_OCCASION,
  occasionTitle,
  toRecipientValues,
  validateOccasion,
  validateRecipientName,
} from './onboardingDraft';

describe('validateRecipientName', () => {
  test('rejects an empty or blank name', () => {
    expect(validateRecipientName('   ')).toBe('Hãy nhập tên hoặc cách gọi.');
  });

  test('accepts a short nickname', () => {
    expect(validateRecipientName('Mẹ')).toBeNull();
  });
});

describe('toRecipientValues', () => {
  test('stores "Khác" when the user picks no relationship', () => {
    expect(toRecipientValues({ name: '  Mẹ ', relationship: null })).toMatchObject({
      name: 'Mẹ',
      relationship: 'OTHER',
      likes: [],
    });
  });
});

describe('occasionTitle', () => {
  test('names a birthday after the recipient', () => {
    expect(occasionTitle('BIRTHDAY', 'Mẹ')).toBe('Sinh nhật Mẹ');
  });

  test('uses a readable title for other occasions', () => {
    expect(occasionTitle('CUSTOM', 'Minh Anh')).toBe('Ngày đặc biệt · Minh Anh');
  });
});

describe('buildEventDraft', () => {
  test('creates a yearly solar event without a year when the year is unknown', () => {
    const draft = buildEventDraft({ ...EMPTY_OCCASION, day: '03', month: '11' }, '7', 'Mẹ');
    expect(draft).toMatchObject({
      title: 'Sinh nhật Mẹ',
      eventType: 'BIRTHDAY',
      recipientIds: ['7'],
      primaryRecipientId: '7',
      calendarType: 'SOLAR',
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

describe('validateOccasion', () => {
  test('asks for day and month when they are empty', () => {
    expect(validateOccasion(EMPTY_OCCASION, 'Mẹ')).toEqual({ date: 'Hãy nhập ngày và tháng.' });
  });

  test('rejects a solar date that does not exist', () => {
    const errors = validateOccasion({ ...EMPTY_OCCASION, day: '31', month: '2' }, 'Mẹ');
    expect(errors.date).toBe('Ngày dương lịch không hợp lệ');
  });

  test('accepts the 30th of a lunar month', () => {
    const fields = { ...EMPTY_OCCASION, day: '30', month: '12', calendarType: 'LUNAR' as const };
    expect(validateOccasion(fields, 'Mẹ')).toEqual({});
  });

  test('rejects an invalid known year', () => {
    const fields = { ...EMPTY_OCCASION, day: '3', month: '11', year: '0', isYearUnknown: false };
    expect(validateOccasion(fields, 'Mẹ').year).toBe('Năm không hợp lệ');
  });
});
