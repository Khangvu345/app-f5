// Đọc ba phản hồi API từ cùng một bản demo mới nạp 1.000 món, không gọi mạng.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const files = process.argv.slice(2);
assert.equal(files.length, 3, 'Cần đúng ba tệp phản hồi /ai/suggestions.');
const catalog = read(new URL('../../../backend/src/main/resources/db/setup/gift-catalog-1000.json', import.meta.url));
const requests = new Set();
const suggestionIds = new Set();
const decimal = (value) => typeof value === 'string' && /^[1-9]\d*$/.test(value);
const expectedVersion = read(files[0]).catalogVersion;
const lists = files.map((file) => {
  const { requestId, status, catalogVersion, suggestions } = read(file);
  assert(decimal(requestId) && !requests.has(requestId), 'Thiếu hoặc trùng mã yêu cầu.');
  requests.add(requestId);
  assert.equal(status, 'GENERATED');
  assert.equal(catalogVersion, expectedVersion);
  assert(['1000', '2000', '3000'].includes(catalogVersion), 'Chỉ dùng với cùng bộ mẫu 1.000 món.');
  assert.equal(suggestions.length, 5);
  const ids = new Set();
  for (const [i, gift] of suggestions.entries()) {
    const { suggestionId, productId } = gift;
    assert.equal(gift.requestId, requestId);
    assert(decimal(suggestionId) && !suggestionIds.has(suggestionId), 'Mã gợi ý thiếu hoặc trùng.');
    suggestionIds.add(suggestionId);
    assert.equal(gift.position, i + 1);
    assert(!gift.caution, 'Có cảnh báo hoặc kết quả dự phòng. Kiểm tra log trước khi chấm R06.');
    assert(decimal(productId) && !ids.has(productId), 'Mã sản phẩm thiếu hoặc trùng.');
    ids.add(productId);
    const source = catalog[Number(productId) - 1];
    assert(source && gift.productVersion === Number(catalogVersion) / 1000, 'Sai mã hoặc phiên bản nguồn.');
    for (const key of ['title', 'priceVnd', 'purchaseUrl', 'imageUrl', 'category']) {
      assert.equal(gift[key], source[key], 'Sai ' + key + ' ở sản phẩm ' + productId);
    }
    assert(!gift.storeAddress && gift.priceVnd >= 300000 && gift.priceVnd <= 500000);
    const reader = [...source.tags, source.category].some((tag) => tag.toLowerCase() === 'đọc sách');
    const enriched = reader
      ? 'Khớp tiêu chí “đọc sách”. Có thể ' + source.giftProfile.purpose[0] + '.'
      : 'Gợi ý dùng để ' + source.giftProfile.purpose[0] + ', trong ngân sách đã chọn.';
    if (catalogVersion !== '1000' || gift.reason === enriched) {
      assert.equal(gift.reason, enriched);
      continue;
    }
    assert.equal(gift.reason, reader
      ? 'Phù hợp với tiêu chí “đọc sách” và nằm trong ngân sách đã chọn.'
      : 'Trong ngân sách đã chọn và có nơi mua trong danh mục.');
  }
  console.log(JSON.stringify({ requestId, catalogVersion, products: [...ids], suggestions: suggestions.map(s => s.suggestionId) }));
  return ids;
});
const common = [...lists[0]].filter((id) => lists.every((list) => list.has(id)));
console.log(JSON.stringify({ common, count: common.length }));
assert(common.length >= 4, 'Chưa đủ bốn mã chung trong cả ba danh sách.');
console.log('Đạt phần đối chiếu phản hồi. Cần kiểm tra model, cấu hình, lịch sử, khóa và tập ứng viên trong log.');
