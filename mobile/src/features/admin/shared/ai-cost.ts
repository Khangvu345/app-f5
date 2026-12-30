import type { AiCost, AiPrice } from '@/types/admin';

const priceTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const usd = new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 10,
});

export function formatUsd(value: number | null | undefined) {
  if (value === undefined || value === null) return 'Chưa có giá';
  return usd.format(value) + ' USD';
}

export function priceDate(price: AiPrice) {
  return priceTime.format(new Date(price.effectiveAt));
}

export function priceRates(price: AiPrice) {
  return (
    'Vào ' +
    formatUsd(price.inputUsdPerMillion) +
    ' · Ra ' +
    formatUsd(price.outputUsdPerMillion)
  );
}

export function parseRate(input: string) {
  const value = input.trim().replace(',', '.');
  if (!/^\d{1,6}(\.\d{1,4})?$/.test(value)) return null;
  return Number(value);
}

export function summarizeCost(rows: AiCost[]) {
  // Cộng đúng 10 chữ số thập phân, chỉ làm tròn sau khi cộng hết kỳ.
  let amount = 0n;
  let missing = 0;
  for (const row of rows) {
    if (row.totalCostUsd === undefined || row.totalCostUsd === null) {
      return { total: '—', detail: 'Thiếu dữ liệu USD' };
    }
    amount += BigInt(row.totalCostUsd.toFixed(10).replace('.', ''));
    missing += row.unpricedRequests;
  }
  const rounded = Number((amount + 50000000n) / 100000000n) / 100;
  const total =
    amount > 0n && rounded === 0 ? '< 0,01 USD' : formatUsd(rounded);
  return {
    total: missing && !amount ? 'Chưa đủ giá' : total,
    detail: missing ? missing + ' yêu cầu chưa có giá' : 'Chi phí ước tính',
  };
}
