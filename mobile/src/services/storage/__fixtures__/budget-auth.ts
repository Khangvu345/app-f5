import type { LocalProfile } from '@/types/local-storage';

let activeProfile: LocalProfile | null = null;

export function setBudgetTestProfile(profile: LocalProfile | null): void {
  activeProfile = profile;
}

export const useAuthStore = {
  getState: () => ({
    status: activeProfile?.serverUserId ? 'authenticated' : 'guest',
    user: activeProfile?.serverUserId ? { id: activeProfile.serverUserId } : null,
    profile: activeProfile,
  }),
};
