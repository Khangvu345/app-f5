import type { EventFormFields } from '../types/events.types';

import {
  draftFromFields,
  emptyFormFields,
  hasErrors,
  lunarDateHint,
  validateEventDraft,
  validateEventUpdate,
  validateNewEventDraft,
} from './eventDraft';

function fields(overrides: Partial<EventFormFields> = {}): EventFormFields {
  return {
    ...emptyFormFields('2026-11-27'),
    title: 'Sinh nhật mẹ',
    recipientIds: ['1'],
    primaryRecipientId: '1',
    day: '15',
    month: '6',
    ...overrides,
  };
}

describe('validateEventDraft', () => {
  it('accepts a complete form', () => {
    expect(hasErrors(validateEventDraft(draftFromFields(fields())))).toBe(false);
  });

  it('requires a title and a recipient with a primary one', () => {
    const errors = validateEventDraft(
      draftFromFields(fields({ title: '  ', recipientIds: [], primaryRecipientId: '' })),
    );
    expect(errors.title).toBeDefined();
    expect(errors.recipients).toBeDefined();
    expect(
      validateEventDraft(
        draftFromFields(fields({ recipientIds: ['1', '2'], primaryRecipientId: '3' })),
      ).recipients,
    ).toBeDefined();
  });

  it('rejects impossible solar and lunar dates', () => {
    expect(
      validateEventDraft(draftFromFields(fields({ day: '31', month: '4' }))).date,
    ).toBeDefined();
    expect(validateEventDraft(draftFromFields(fields({ day: 'ab' }))).date).toBeDefined();
    expect(
      validateEventDraft(draftFromFields(fields({ calendarType: 'LUNAR', day: '31' }))).date,
    ).toBeDefined();
    expect(
      validateEventDraft(draftFromFields(fields({ calendarType: 'LUNAR', day: '30' }))).date,
    ).toBeUndefined();
  });

  it('allows Feb 29 only when the year is unknown or leap', () => {
    const feb29 = fields({ day: '29', month: '2' });
    expect(validateEventDraft(draftFromFields({ ...feb29, year: '' })).date).toBeUndefined();
    expect(validateEventDraft(draftFromFields({ ...feb29, year: '2025' })).date).toBeDefined();
  });

  it('needs a year for one-off events and parses the budget', () => {
    const once = validateEventDraft(draftFromFields(fields({ isRecurring: false, year: '' })));
    expect(once.year).toBeDefined();
    expect(draftFromFields(fields({ budget: '1.500.000' })).defaultBudget).toBe(1500000);
    expect(validateEventDraft(draftFromFields(fields({ budget: '0' }))).budget).toBeDefined();
  });
});

describe('validateNewEventDraft', () => {
  const once = (overrides: Partial<EventFormFields>) =>
    draftFromFields(fields({ isRecurring: false, ...overrides }));

  it('chặn hôm qua, nhận hôm nay và ngày mai theo dương lịch', () => {
    const draft = once({ day: '28', month: '12', year: '2026' });
    expect(validateNewEventDraft(draft, '2026-12-29').date).toMatch(/đã qua/);
    expect(validateNewEventDraft(draft, '2026-12-28')).toEqual({});
    expect(validateNewEventDraft(draft, '2026-12-27')).toEqual({});
  });

  it('so ngày âm lịch theo ngày dương tương ứng', () => {
    // Mùng 1 Tết năm âm 2027 là 06/02/2027.
    const tet = once({ calendarType: 'LUNAR', day: '1', month: '1', year: '2027' });
    expect(validateNewEventDraft(tet, '2027-02-07').date).toContain('06/02/2027');
    expect(validateNewEventDraft(tet, '2027-02-06')).toEqual({});
    expect(validateNewEventDraft(tet, '2027-02-05')).toEqual({});
  });

  it('không chặn sự kiện lặp có năm gốc đã qua', () => {
    const birthday = draftFromFields(fields({ year: '1970' }));
    expect(validateNewEventDraft(birthday, '2026-12-28')).toEqual({});
  });

  it('giữ lỗi định dạng và không chặn khi sửa sự kiện cũ', () => {
    expect(validateNewEventDraft(once({ day: '31', month: '4' }), '2026-12-28').date).toBe(
      'Ngày dương lịch không hợp lệ',
    );
    expect(validateNewEventDraft(once({ year: '' }), '2026-12-28').year).toBeDefined();
    expect(validateEventDraft(once({ year: '2020' }))).toEqual({});
  });
});

describe('validateEventUpdate', () => {
  const once = (overrides: Partial<EventFormFields>) =>
    draftFromFields(fields({ isRecurring: false, day: '20', month: '12', ...overrides }));
  const today = '2026-12-28';

  it('chặn đổi sang ngày đã qua ở cả hai loại lịch', () => {
    const upcoming = once({ day: '30' });
    expect(validateEventUpdate(once({ day: '27' }), upcoming, today).date).toMatch(/đã qua/);
    expect(
      validateEventUpdate(once({ calendarType: 'LUNAR', day: '19', month: '11' }), upcoming, today)
        .date,
    ).toContain('27/12/2026');
    expect(validateEventUpdate(once({ day: '28' }), upcoming, today)).toEqual({});
  });

  it('giữ ngày cũ thì vẫn sửa được thông tin khác', () => {
    expect(validateEventUpdate(once({ title: 'Tên mới' }), once({}), today)).toEqual({});
    expect(validateEventUpdate(once({ day: '21' }), once({}), today).date).toBeDefined();
  });

  it('chặn khi tắt lặp mà ngày gốc đã qua, không chặn sự kiện lặp', () => {
    const yearly = once({ isRecurring: true, year: '1990' });
    expect(validateEventUpdate(once({ year: '1990' }), yearly, today).date).toBeDefined();
    expect(validateEventUpdate(yearly, yearly, today)).toEqual({});
  });
});

describe('lunarDateHint', () => {
  const lunar = (overrides: Partial<EventFormFields>) =>
    draftFromFields(
      fields({ calendarType: 'LUNAR', day: '19', month: '11', year: '2026', ...overrides }),
    );

  it('đổi đúng năm âm đã nhập khi sự kiện không lặp', () => {
    // 19/11 âm của năm âm 2025 mới là 07/01/2026.
    expect(lunarDateHint(lunar({ isRecurring: false }), '2026-12-28')).toContain('27/12/2026');
    expect(lunarDateHint(lunar({ isRecurring: false, year: '2025' }), '2026-12-28')).toContain(
      '07/01/2026',
    );
  });

  it('hiện lần tới khi lặp hằng năm và ẩn khi thiếu dữ liệu', () => {
    expect(lunarDateHint(lunar({}), '2026-12-27')).toContain('Lần tới rơi vào ngày 27/12/2026');
    expect(lunarDateHint(lunar({}), '2026-12-28')).toMatch(/\/2027 dương lịch/);
    expect(lunarDateHint(lunar({ isRecurring: false, year: '' }), '2026-12-28')).toBeUndefined();
    expect(lunarDateHint(lunar({ calendarType: 'SOLAR' }), '2026-12-28')).toBeUndefined();
  });
});
