import { useAuthStore } from '@/store/auth.store';
import { BudgetError } from '@/types/budget';
import type { LocalProfile } from '@/types/local-storage';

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
