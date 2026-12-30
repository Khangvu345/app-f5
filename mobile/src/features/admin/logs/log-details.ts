import type { AiLog } from '@/types/admin';

import { formatUsd, priceDate, priceRates } from '../shared/ai-cost';

import {
  logDay,
  logTime,
  OUTCOME_LABELS,
  STATUS_LABELS,
} from './log-display';

const numberFormat = new Intl.NumberFormat('vi-VN');

export function formatLogDateTime(value: string) {
  const day = logDay(value);
  if (!day) return value;

  const date = day.split('-').reverse().join('/');
  return `${date} · ${logTime(value)}`;
}

function formatDuration({ completedAt, createdAt }: AiLog) {
  if (!completedAt) return undefined;

  const duration = Date.parse(completedAt) - Date.parse(createdAt);
  return duration >= 0 ? `${numberFormat.format(duration)} ms` : undefined;
}

function formatTokens({ tokenInput, tokenOutput }: AiLog) {
  if (tokenInput === undefined && tokenOutput === undefined) return undefined;

  return `${tokenInput ?? '—'} / ${tokenOutput ?? '—'}`;
}

export function getLogDetailRows(log: AiLog, isExpanded: boolean) {
  const status = log.status
    ? STATUS_LABELS[log.status]
    : OUTCOME_LABELS[log.outcome];

  const rows = [
    { label: 'Mã yêu cầu', value: log.requestId },
    { label: 'Mã sản phẩm', value: log.productId },
    { label: 'Trạng thái', value: status },
    { label: 'Thời gian xử lý', value: formatDuration(log) },
    { label: 'Mô hình', value: log.model },
    { label: 'Token vào / ra', value: formatTokens(log) },
    {
      label: 'Chi phí ước tính',
      value:
        log.operation === 'AI_REQUEST'
          ? log.status === 'QUEUED'
            ? 'Chờ kết quả'
            : formatUsd(log.costUsd)
          : undefined,
    },
    { label: 'Phiên bản giá', value: log.price?.id },
    { label: 'Hiệu lực', value: log.price && priceDate(log.price) },
    {
      label: 'Đơn giá / triệu token',
      value: log.price && priceRates(log.price),
    },
    { label: 'Gói', value: log.planType },
  ];

  if (isExpanded) {
    const { completedAt, fallbackUsed: isFallbackUsed } = log;
    const completionTime = completedAt && formatLogDateTime(completedAt);
    const fallback = isFallbackUsed ? 'Có' : 'Không';

    rows.push(
      { label: 'Kết quả', value: log.outcome },
      { label: 'Hoàn tất lúc', value: completionTime },
      {
        label: 'Dùng dự phòng',
        value: isFallbackUsed === undefined ? undefined : fallback,
      },
      { label: 'Lượt/ngày', value: log.requestsPerDay?.toString() },
      { label: 'Món/lượt', value: log.suggestionsPerRequest?.toString() },
      { label: 'Phiên bản danh mục', value: log.catalogVersion },
      { label: 'Bản dựng', value: log.buildSha },
    );
  }

  return rows.filter(({ value }) => value !== undefined && value !== null);
}
