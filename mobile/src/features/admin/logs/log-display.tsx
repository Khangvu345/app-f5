import { Badge } from '@/components/ui/Badge';
import type { AiLog, AiStatus } from '@/types/admin';

import { vietnamDay } from '../operations/admin-dates';

export const LOG_TITLES: Record<AiLog['operation'], string> = {
  AI_REQUEST: 'Yêu cầu gợi ý quà',
  AI_FALLBACK: 'Gợi ý quà dự phòng',
  PRODUCT_READ: 'Đọc sản phẩm',
  PRODUCT_CREATE: 'Tạo sản phẩm',
  PRODUCT_UPDATE: 'Cập nhật sản phẩm',
  PRODUCT_DELETE: 'Ngừng bán sản phẩm',
};

const clock = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

export function logTime(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? clock.format(timestamp) : value;
}

export function logDay(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? vietnamDay(timestamp) : '';
}

export const STATUS_LABELS: Record<AiStatus, string> = {
  FAILED: 'Thất bại',
  PARTIAL: 'Một phần',
  GENERATED: 'Thành công',
  EMPTY: 'Không có kết quả',
  QUEUED: 'Đang chờ',
};
export const OUTCOME_LABELS: Record<AiLog['outcome'], string> = {
  SUCCESS: 'Thành công',
  FAILURE: 'Thất bại',
  PENDING: 'Đang chờ',
};
export function logTitle(log: AiLog) {
  if (log.errorCode === 'MODEL_ERROR') return 'Lỗi mô hình gợi ý quà';
  if (log.status === 'EMPTY') return 'Không tìm thấy quà phù hợp';
  if (log.status === 'PARTIAL') return 'Chỉ tìm được một phần gợi ý';
  return LOG_TITLES[log.operation];
}

export function LogBadge({ log }: { log: AiLog }) {
  if (log.outcome === 'FAILURE' || log.status === 'FAILED') {
    return (
      <Badge
        label="LỖI"
        tone="danger"
      />
    );
  }
  if (
    log.outcome === 'PENDING' ||
    log.status === 'PARTIAL' ||
    log.status === 'EMPTY'
  ) {
    return (
      <Badge
        label="CẢNH BÁO"
        tone="warning"
      />
    );
  }
  return (
    <Badge
      label="THÔNG TIN"
      tone="primary"
    />
  );
}
