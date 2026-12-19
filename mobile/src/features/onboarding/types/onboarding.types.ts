import type { CalendarType, EventType } from '@/features/events/types/events.types';
import type { Relationship } from '@/features/recipients/types/recipients.types';

/** Các loại dịp có ở bước 2 (SCR-01c). */
export type OccasionChoice = Extract<EventType, 'BIRTHDAY' | 'ANNIVERSARY' | 'HOLIDAY' | 'CUSTOM'>;

/**
 * Người nhận đầu tiên nhập ở bước 1 (SCR-01b). Theo #11, hồ sơ mới cần tên và ngày sinh đủ
 * ngày, tháng, năm; ngày sinh này độc lập với ngày của dịp ở bước 2.
 */
export interface FirstRecipient {
  name: string;
  /** `null` = người dùng không chọn, sẽ lưu là "Khác". */
  relationship: Relationship | null;
  birthDay: string;
  birthMonth: string;
  birthYear: string;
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

export type RecipientErrors = Partial<Record<'name' | 'birth', string>>;

/**
 * Mã thao tác dùng cho việc lưu. Cùng một mã khi thử lại nghĩa là cùng một bản ghi:
 * - `recipientOperationId`: sinh một lần cho cả phiên onboarding.
 * - `eventOperationId`: sinh lại khi nội dung dịp đổi.
 */
export interface OnboardingOperations {
  recipientOperationId: string;
  eventOperationId: string;
  /** ID người nhận đã lưu trong phiên này (nếu có), để không tạo lại người nhận. */
  savedRecipientId: string | null;
}

export type OnboardingSaveResult =
  | { status: 'saved'; recipientId: string; eventTitle: string | null; eventId: string | null }
  | { status: 'limit-reached'; recipientId: string | null }
  /** Chưa đủ ngày sinh nên chưa tạo hồ sơ thật; người dùng cần lưu nháp. */
  | { status: 'needs-birth' }
  /** Dịp không hợp lệ (ví dụ tiêu đề quá 150 ký tự); chưa tạo gì, người dùng sửa rồi lưu lại. */
  | { status: 'invalid-occasion'; message: string };

/** Bảng đề nghị bật thông báo chờ hiện trên Trang chủ sau khi xong onboarding. */
export interface PermissionPrompt {
  eventTitle: string;
  /** Dịp vừa tạo; có quyền thông báo thì đặt lịch nhắc mặc định cho dịp này. */
  eventId: string | null;
  /** Hồ sơ sở hữu dịp; đổi hồ sơ thì bỏ lời nhắc để không đặt nhắc nhầm sang hồ sơ khác. */
  dbName: string;
}
