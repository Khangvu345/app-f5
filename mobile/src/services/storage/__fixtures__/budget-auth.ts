import type { User } from '@/types/auth';
import type { LocalProfile } from '@/types/local-storage';

let activeProfile: LocalProfile | null = null;
let activePlan: User['planType'] = 'FREE';

export function setBudgetTestProfile(
  profile: LocalProfile | null,
  planType: User['planType'] = 'FREE',
): void {
  activeProfile = profile;
  activePlan = planType;
}

export const useAuthStore = {
  getState: () => ({
    status: activeProfile?.serverUserId ? 'authenticated' : 'guest',
    user: activeProfile?.serverUserId
      ? { id: activeProfile.serverUserId, planType: activePlan }
      : null,
    profile: activeProfile,
  }),
};
