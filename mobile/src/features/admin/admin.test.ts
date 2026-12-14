import { endOfVietnamDay, startOfVietnamDay, validatePeriod, vietnamDay } from './admin-dates';
import { productDraft, productInput, productPatch } from './admin-product';

test('drills into one complete Vietnamese day, excluding the next midnight', () => {
  expect(vietnamDay(Date.parse('2026-12-31T17:00:00Z'))).toBe('2027-01-01');
  expect(startOfVietnamDay('2026-12-31')).toBe('2026-12-31T00:00:00+07:00');
  expect(endOfVietnamDay('2026-12-31')).toBe('2027-01-01T00:00:00+07:00');
  expect(validatePeriod('2026-02-29', '')).toBeTruthy();
  expect(validatePeriod('2026-02-10', '2026-02-09')).toBeTruthy();
});

test('submits only changed catalog fields and requires a purchase source', () => {
  const product = {
    title: 'Đèn',
    priceVnd: 450000,
    productId: '9007199254740993',
    version: 7,
    active: true,
    catalogVersion: '18',
    storeAddress: 'Cửa hàng thử nghiệm',
  };
  const draft = productDraft(product);
  expect(productPatch(product, product)).toBeNull();
  expect(productPatch(product, { ...product, priceVnd: 550000 })).toEqual({
    priceVnd: 550000,
    expectedVersion: 7,
  });
  expect(typeof productInput({ ...draft, storeAddress: '' }, null)).toBe('string');
  expect(typeof productInput({ ...draft, purchaseUrl: 'http://example.invalid' }, null)).toBe(
    'string',
  );
});
