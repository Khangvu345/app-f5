import type { OccasionFields } from '@/features/onboarding/types/onboarding.types';
import type { Relationship } from '@/features/recipients/types/recipients.types';

/** Nháp onboarding còn thiếu ngày sinh, lưu trên thiết bị cho đến khi hoàn thiện hồ sơ. */
export interface OnboardingDraft {
  name: string;
  relationship: Relationship | null;
  occasion: OccasionFields | null;
}
