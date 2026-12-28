import { actualPriceToSave, suggestActualPrice } from './giftPrice';

function gift(actual: number | null, estimated: number | null, hasForeignPrice = 0) {
  return { actualAmountX100: actual, estimatedAmountX100: estimated, hasForeignPrice };
}

describe('suggestActualPrice', () => {
  it('ưu tiên giá thực tế, rồi giá dự kiến, thiếu cả hai thì để trống', () => {
    expect(suggestActualPrice(gift(45000000, 50000000))).toBe('450.000');
    expect(suggestActualPrice(gift(0, 50000000))).toBe('0');
    expect(suggestActualPrice(gift(null, 50000000))).toBe('500.000');
    expect(suggestActualPrice(gift(null, 0))).toBe('');
    expect(suggestActualPrice(gift(null, null))).toBe('');
    expect(suggestActualPrice(null)).toBe('');
  });

  it('không điền giá dự kiến khi quà đã trả bằng ngoại tệ', () => {
    expect(suggestActualPrice(gift(null, 50000000, 1))).toBe('');
  });

  it('để trống thay vì cắt bớt số vượt giới hạn ô nhập', () => {
    expect(suggestActualPrice(gift(null, 1e16))).toBe('');
  });
});

describe('actualPriceToSave', () => {
  it('không ghi lại giá thực tế nếu người dùng giữ nguyên', () => {
    expect(actualPriceToSave(gift(45000050, null), '450.001')).toBeNull();
    expect(actualPriceToSave(gift(45000000, null), '400.000')).toBe(400000);
  });

  it('ghi giá dự kiến đã điền sẵn hoặc giá sửa lại', () => {
    expect(actualPriceToSave(gift(null, 50000000), '500.000')).toBe(500000);
    expect(actualPriceToSave(gift(null, 50000000), '450.000')).toBe(450000);
    expect(actualPriceToSave(gift(null, 50000000), '')).toBeNull();
  });
});
