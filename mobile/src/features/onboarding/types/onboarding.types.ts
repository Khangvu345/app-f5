import type { CalendarType, EventType } from '@/features/events/types/events.types';
import type { Relationship } from '@/features/recipients/types/recipients.types';

/** Các loại dịp có ở bước 2 (SCR-01c). */
export type OccasionChoice = Extract<EventType, 'BIRTHDAY' | 'ANNIVERSARY' | 'HOLIDAY' | 'CUSTOM'>;

/** Người nhận đầu tiên nhập ở bước 1 (SCR-01b). */
export interface FirstRecipient {
  name: string;
  /** `null` = người dùng không chọn, sẽ lưu là "Khác". */
  relationship: Relationship | null;
}

/** Dữ liệu ô nhập ở bước 2 (SCR-01c), giữ dạng chuỗi như người dùng gõ. */
export interface OccasionFields {
  occasion: OccasionChoice;
  day: string;
  month: string;
  year: string;
  isYearUnknown: boolean;
  calendarType: CalendarType;
}

export type OccasionErrors = Partial<Record<'date' | 'year', string>>;

export type OnboardingSaveResult =
  | { status: 'saved'; eventTitle: string | null; eventId: string | null }
  | { status: 'limit-reached' };

/** Bảng đề nghị bật thông báo chờ hiện trên Trang chủ sau khi xong onboarding. */
export interface PermissionPrompt {
  eventTitle: string;
  /** Dịp vừa tạo; có quyền thông báo thì đặt lịch nhắc mặc định cho dịp này. */
  eventId: string | null;
}
