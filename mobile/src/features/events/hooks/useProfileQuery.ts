import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useAuthStore } from '@/store/auth.store';
import type { LocalProfile } from '@/types/local-storage';

export type LoadState<T> =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T };

interface QueryResult<T> {
  state: LoadState<T>;
  reload: () => void;
}

/**
 * Chạy truy vấn SQLite của hồ sơ hiện hành mỗi khi màn hình được focus.
 * `load` phải ổn định (bọc bằng useCallback) để tránh tải lại liên tục.
 */
export function useProfileQuery<T>(load: (profile: LocalProfile) => Promise<T>): QueryResult<T> {
  const profile = useAuthStore((s) => s.profile);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    profile: LocalProfile;
    load: typeof load;
    revision: number;
    state: LoadState<T>;
  } | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!profile) return;
      let isCancelled = false;

      async function query(currentProfile: LocalProfile) {
        let state: LoadState<T>;
        try {
          const data = await load(currentProfile);
          state = { status: 'ready', data };
        } catch {
          state = { status: 'error', message: 'Không tải được dữ liệu. Vui lòng thử lại.' };
        }
        if (!isCancelled) setResult({ profile: currentProfile, load, revision, state });
      }

      void query(profile);
      return () => {
        isCancelled = true;
      };
    }, [load, profile, revision]),
  );

  const reload = useCallback(() => {
    setRevision((current) => current + 1);
  }, []);

  const state =
    result?.profile === profile && result.load === load && result.revision === revision
      ? result.state
      : { status: 'loading' as const };
  return { state, reload };
}
