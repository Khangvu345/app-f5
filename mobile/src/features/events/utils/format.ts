/** 1500000 -> "1.500.000đ". Ưu tiên chuỗi _x100 nếu có để giữ độ chính xác. */
export function formatMoney(amount: number, amountX100?: string | null): string {
  const rounded =
    typeof amountX100 === 'string' ? (BigInt(amountX100) + 50n) / 100n : Math.round(amount);
  return `${String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}đ`;
}

/** "1.500.000" hoặc "1500000" -> 1500000; rỗng hoặc không hợp lệ -> null. */
export function parseMoneyInput(text: string): number | null {
  const digits = text.replace(/[^\d]/g, '');
  if (digits.length === 0) return null;
  const value = Number(digits);
  return Number.isSafeInteger(value) ? value : null;
}

export function formatMoneyInput(value: number | null): string {
  if (value === null) return '';
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function progressPercent(done: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((done / total) * 100);
}
