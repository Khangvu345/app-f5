import { productDraft, productInput, productPatch } from './admin-product';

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
