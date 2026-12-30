import { useCallback, useState } from 'react';

import {
  readOnboardingDraft,
  type OnboardingDraft,
} from '@/services/storage/onboarding-draft-storage';
import { useAuthStore } from '@/store/auth.store';

/**
 * Nháp của hồ sơ đang mở. `undefined` = chưa đọc xong (hoặc vừa đổi hồ sơ), `null` = không có nháp.
 * Kết quả gắn với hồ sơ đã đọc, nên đổi sang hồ sơ khác thì nháp cũ không còn được trả về.
 */
export function useOnboardingDraft() {
  const profile = useAuthStore((state) => state.profile);
  const [loaded, setLoaded] = useState<{ dbName: string; draft: OnboardingDraft | null } | null>(
    null,
  );

  const reload = useCallback(async () => {
    if (!profile) return;
    const draft = await readOnboardingDraft(profile);
    setLoaded({ dbName: profile.dbName, draft });
  }, [profile]);

  const draft = profile && loaded?.dbName === profile.dbName ? loaded.draft : undefined;
  return { profile, draft, reload };
}
