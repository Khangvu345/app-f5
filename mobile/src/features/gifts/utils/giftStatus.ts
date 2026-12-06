import type { GiftReaction, GiftStatus } from '../types/gifts.types';

/** Khớp trigger `gifts_check_status` trong schema SQLite. */
export const GIFT_STATUS_TRANSITIONS: Record<GiftStatus, readonly GiftStatus[]> = {
  IDEA: ['CONSIDERING', 'SELECTED', 'CANCELLED'],
  CONSIDERING: ['IDEA', 'SELECTED', 'CANCELLED'],
  SELECTED: ['CONSIDERING', 'PURCHASED', 'CANCELLED'],
  PURCHASED: ['GIVEN', 'RETURNED', 'CANCELLED'],
  GIVEN: ['RETURNED'],
  RETURNED: [],
  CANCELLED: [],
};

export const GIFT_STATUS_LABELS: Record<GiftStatus, string> = {
  IDEA: 'Ý tưởng',
  CONSIDERING: 'Đang cân nhắc',
  SELECTED: 'Đã chọn',
  PURCHASED: 'Đã mua',
  GIVEN: 'Đã tặng',
  RETURNED: 'Đã trả lại',
  CANCELLED: 'Đã huỷ',
};

export const GIFT_STATUS_HINTS: Record<GiftStatus, string> = {
  IDEA: 'Mới lưu lại',
  CONSIDERING: 'So sánh với ý tưởng khác',
  SELECTED: 'Quyết định tặng món này',
  PURCHASED: 'Cần nhập giá thực tế',
  GIVEN: 'Lưu vào lịch sử quà',
  RETURNED: 'Món quà được trả lại',
  CANCELLED: 'Không tặng món này nữa',
};

export const GIFT_REACTION_LABELS: Record<GiftReaction, string> = {
  LOVED: 'Rất thích',
  LIKED: 'Thích',
  NEUTRAL: 'Bình thường',
  UNKNOWN: 'Chưa biết',
};

export const GIFT_REACTIONS: readonly GiftReaction[] = ['LOVED', 'LIKED', 'NEUTRAL', 'UNKNOWN'];

export function getNextStatuses(from: GiftStatus): readonly GiftStatus[] {
  return GIFT_STATUS_TRANSITIONS[from];
}

export function canTransition(from: GiftStatus, to: GiftStatus): boolean {
  return GIFT_STATUS_TRANSITIONS[from].includes(to);
}

/** Chỉ trả bước chuyển trực tiếp được schema cho phép. */
export function getTransitionPath(from: GiftStatus, to: GiftStatus): GiftStatus[] | null {
  if (from === to) return [];
  return canTransition(from, to) ? [to] : null;
}

export type GiftTab = 'IDEA' | 'SELECTED' | 'PURCHASED' | 'GIVEN';

export const GIFT_TABS: readonly { value: GiftTab; label: string }[] = [
  { value: 'IDEA', label: 'Ý tưởng' },
  { value: 'SELECTED', label: 'Đã chọn' },
  { value: 'PURCHASED', label: 'Đã mua' },
  { value: 'GIVEN', label: 'Đã tặng' },
];

/** Tab hiển thị của một trạng thái; món đã huỷ không nằm trong tab nào. */
export function tabOfStatus(status: GiftStatus): GiftTab | null {
  if (status === 'IDEA' || status === 'CONSIDERING') return 'IDEA';
  if (status === 'SELECTED') return 'SELECTED';
  if (status === 'PURCHASED') return 'PURCHASED';
  if (status === 'GIVEN' || status === 'RETURNED') return 'GIVEN';
  return null;
}
