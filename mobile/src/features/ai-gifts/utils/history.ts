import type { GiftResult } from '../services/suggestions';

export function mergeHistory(previous: GiftResult[], results: GiftResult[]) {
  const unique = new Map(previous.map((item) => [item.requestId, item]));
  for (const item of results) if (!unique.has(item.requestId)) unique.set(item.requestId, item);
  return Array.from(unique.values());
}

export function historyTitle(item: GiftResult, labels: ReadonlyMap<string, string>) {
  const date = new Date(item.createdAt ?? '');
  const time = Number.isNaN(date.getTime())
    ? 'Chưa có thời gian'
    : date.toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });
  return [labels.get(item.requestId), time].filter(Boolean).join(' · ');
}
