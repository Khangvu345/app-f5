import { endOfVietnamDay, startOfVietnamDay, validatePeriod, vietnamDay } from './admin-dates';

test('drills into one complete Vietnamese day, excluding the next midnight', () => {
  expect(vietnamDay(Date.parse('2026-12-31T17:00:00Z'))).toBe('2027-01-01');
  expect(startOfVietnamDay('2026-12-31')).toBe('2026-12-31T00:00:00+07:00');
  expect(endOfVietnamDay('2026-12-31')).toBe('2027-01-01T00:00:00+07:00');
  expect(validatePeriod('2026-02-29', '')).toBeTruthy();
  expect(validatePeriod('2026-02-10', '2026-02-09')).toBeTruthy();
});
