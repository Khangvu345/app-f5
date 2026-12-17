import { formatUsd, parseRate, summarizeCost } from './ai-cost';

const item = {
  model: 'gemini-test',
  requests: 1,
  totalCostUsd: 0.0025,
  unpricedRequests: 0,
};

test('chấp nhận đơn giá 0, dấu phẩy và tối đa 4 chữ số thập phân', () => {
  expect(parseRate('0')).toBe(0);
  expect(parseRate(' 0,1234 ')).toBe(0.1234);
  expect(parseRate('999999.9999')).toBe(999999.9999);
  for (const value of ['', '-1', '1000000', '1e2', '0.12345', '0,1.1']) {
    expect(parseRate(value)).toBeNull();
  }
});

test('giữ chi phí nhỏ trong nhật ký, chỉ làm tròn sau khi cộng kỳ', () => {
  expect(formatUsd(0.0000000001)).toBe('0,0000000001 USD');
  expect(summarizeCost([item]).total).toBe('< 0,01 USD');
  expect(summarizeCost([item, item]).total).toBe('0,01 USD');
});

test('phân biệt thiếu giá với đơn giá bằng 0', () => {
  expect(formatUsd(undefined)).toBe('Chưa có giá');
  expect(formatUsd(0)).toBe('0,00 USD');
  const unknown = { ...item, unpricedRequests: 1, totalCostUsd: 0 };
  expect(summarizeCost([unknown]).total).toBe('Chưa đủ giá');
  expect(summarizeCost([item, unknown]).detail).toContain('1 yêu cầu');
});
