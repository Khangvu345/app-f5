import { useCallback, useState } from 'react';

import {
  clearOnboardingDraft,
  readOnboardingDraft,
  type OnboardingDraft,
} from '@/services/storage/onboarding-draft-storage';

/**
 * Nháp chưa hoàn thiện trên thiết bị. `undefined` = chưa đọc xong, `null` = không có nháp.
 */
export function useOnboardingDraft() {
  const [draft, setDraft] = useState<OnboardingDraft | null | undefined>(undefined);

  const reload = useCallback(async () => {
    setDraft(await readOnboardingDraft());
  }, []);

  const clear = useCallback(async () => {
    await clearOnboardingDraft();
    setDraft(null);
  }, []);

  return { draft, reload, clear };
}
