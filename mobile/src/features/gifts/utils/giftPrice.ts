import type { Gift } from '../types/gifts.types';

import { formatVndInput, parseVndInput } from './formatVnd';

type PricedGift = Pick<Gift, 'actualAmountX100' | 'estimatedAmountX100' | 'hasForeignPrice'>;

/** Giá điền sẵn khi mua/tặng: giá thực tế đã lưu, rồi giá dự kiến; thiếu cả hai thì để trống. */
export function suggestActualPrice(gift: PricedGift | null): string {
  if (!gift) return '';
  // Đã trả bằng ngoại tệ: điền giá dự kiến VND sẽ tạo thêm một khoản chi trùng.
  if (gift.actualAmountX100 === null && gift.hasForeignPrice) return '';
  const amountX100 = gift.actualAmountX100 ?? (gift.estimatedAmountX100 || null);
  if (amountX100 === null) return '';
  const digits = String(Math.round(amountX100 / 100));
  // Quá giới hạn ô nhập thì để trống thay vì cắt bớt chữ số.
  return parseVndInput(digits) === null ? '' : formatVndInput(digits);
}

/** Giá cần ghi; null khi để trống hoặc giữ nguyên giá thực tế đã lưu (không ghi lại khoản chi). */
export function actualPriceToSave(gift: PricedGift | null, text: string): number | null {
  if (gift && gift.actualAmountX100 !== null && text === suggestActualPrice(gift)) return null;
  return parseVndInput(text);
}
