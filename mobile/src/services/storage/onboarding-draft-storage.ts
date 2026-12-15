import * as SecureStore from 'expo-secure-store';

import type { OnboardingDraft } from '@/types/onboarding-draft';

export type { OnboardingDraft };

const DRAFT_KEY = 'onboarding_draft_v1';

export async function saveOnboardingDraft(draft: OnboardingDraft): Promise<void> {
  await SecureStore.setItemAsync(DRAFT_KEY, JSON.stringify(draft));
}

/** Đọc nháp đã lưu; không đọc được hoặc dữ liệu hỏng thì coi như không có nháp. */
export async function readOnboardingDraft(): Promise<OnboardingDraft | null> {
  try {
    const raw = await SecureStore.getItemAsync(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as OnboardingDraft) : null;
  } catch {
    return null;
  }
}

export async function clearOnboardingDraft(): Promise<void> {
  await SecureStore.deleteItemAsync(DRAFT_KEY);
}
