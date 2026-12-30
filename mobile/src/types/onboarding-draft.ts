import type { OccasionFields } from '@/features/onboarding/types/onboarding.types';
import type { Relationship } from '@/features/recipients/types/recipients.types';

/**
 * Nháp onboarding của một hồ sơ, lưu trên thiết bị cho đến khi hoàn thiện.
 * - `recipientId = null`: chưa tạo người nhận thật, còn thiếu ngày sinh.
 * - `recipientId` có giá trị: người nhận đã lưu, chỉ còn dịp đang chờ (ví dụ vì hết lượt).
 */
export interface OnboardingDraft {
  name: string;
  relationship: Relationship | null;
  occasion: OccasionFields | null;
  /**
   * Ngày sinh đã biết để điền sẵn khi hoàn thiện: đủ ngày/tháng/năm nếu nháp được giữ vì hết lượt
   * người nhận, hoặc chỉ ngày/tháng từ dịp Sinh nhật không rõ năm.
   */
  knownBirthDay: string;
  knownBirthMonth: string;
  knownBirthYear: string;
  recipientId: string | null;
  /** Giữ nguyên qua các lần thử lại, kể cả sau khi mở lại app, để không tạo trùng hay trừ thêm lượt. */
  recipientOperationId: string;
  eventOperationId: string;
}
