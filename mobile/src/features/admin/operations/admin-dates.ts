export function isIsoDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export function vietnamDay(now = Date.now()) {
  return new Date(now + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function startOfVietnamDay(day: string) {
  return `${day}T00:00:00+07:00`;
}

export function endOfVietnamDay(day: string) {
  const next = new Date(Date.parse(day) + 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  return startOfVietnamDay(next);
}

export function validatePeriod(from: string, to: string) {
  if ((from && !isIsoDay(from)) || (to && !isIsoDay(to))) {
    return 'Nhập ngày theo định dạng YYYY-MM-DD.';
  }
  if (from && to && from > to) {
    return 'Ngày kết thúc phải từ ngày bắt đầu trở đi.';
  }
  return '';
}
