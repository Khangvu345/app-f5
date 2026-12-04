export function formatMoneyX100(value: string): string {
  const amount = BigInt(value);
  const isNegative = amount < 0n;
  const absoluteAmount = isNegative ? -amount : amount;
  const whole = (absoluteAmount / 100n).toString();
  const decimal = absoluteAmount % 100n;
  const formatted = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sign = isNegative ? '-' : '';

  return decimal === 0n
    ? `${sign}${formatted}đ`
    : `${sign}${formatted},${String(decimal).padStart(2, '0')}đ`;
}
