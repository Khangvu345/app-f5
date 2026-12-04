import { useAuthStore } from '@/store/auth.store';
import { BudgetError } from '@/types/budget';
import type { LocalProfile } from '@/types/local-storage';

import { openProfileDatabase, ProfileMismatchError } from './profile-db';

export async function openBudgetDatabase(profile: LocalProfile) {
  try {
    return await openProfileDatabase(profile.dbName, profile.serverUserId);
  } catch (error) {
    if (error instanceof ProfileMismatchError) {
      throw new BudgetError('PROFILE_MISMATCH', 'Hồ sơ ngân sách không hợp lệ');
    }
    throw error;
  }
}

export function assertActiveBudgetProfile(profile: LocalProfile): void {
  const current = useAuthStore.getState();
  if (profile.serverUserId === null || current.status !== 'authenticated') {
    throw new BudgetError('LOGIN_REQUIRED', 'Cần đăng nhập để dùng ngân sách');
  }
  if (
    current.user?.id !== profile.serverUserId ||
    current.profile?.serverUserId !== profile.serverUserId ||
    current.profile?.dbName !== profile.dbName
  ) {
    throw new BudgetError('PROFILE_MISMATCH', 'Hồ sơ ngân sách đã thay đổi');
  }
}
