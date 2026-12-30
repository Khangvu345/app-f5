import * as SecureStore from 'expo-secure-store';

/** Khóa SecureStore của nháp onboarding, mỗi hồ sơ một khóa. Dùng chung cho đọc, ghi và dọn dẹp. */
export function onboardingDraftKey(dbName: string): string {
  return `onboarding_draft_v2.${dbName}`;
}

/**
 * Xóa nháp onboarding của các hồ sơ đã bị xóa khỏi máy. Chỉ đụng tới khóa của đúng các hồ sơ này.
 * Lỗi được ném ra để luồng xóa tài khoản thử lại, không bỏ sót nháp còn lại.
 */
export async function clearOnboardingDraftsFor(dbNames: readonly string[]): Promise<void> {
  for (const dbName of dbNames) {
    await SecureStore.deleteItemAsync(onboardingDraftKey(dbName));
  }
}
