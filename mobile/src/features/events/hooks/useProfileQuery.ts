import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { useAuthStore } from '@/store/auth.store';
import type { LocalProfile } from '@/types/local-storage';

export type LoadState<T> =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T };

interface QueryResult<T> {
  state: LoadState<T>;
  /** Hiện trạng thái đang tải (dùng khi thử lại sau lỗi). */
  reload: () => void;
  /** Tải lại âm thầm: giữ dữ liệu đang hiện, không hiện spinner toàn màn. */
  refresh: () => void;
}

/**
 * Chạy truy vấn SQLite của hồ sơ hiện hành mỗi khi màn hình được focus.
 * `load` phải ổn định (bọc bằng useCallback) để tránh tải lại liên tục.
 */
export function useProfileQuery<T>(load: (profile: LocalProfile) => Promise<T>): QueryResult<T> {
  const profile = useAuthStore((s) => s.profile);
  const [result, setResult] = useState<{ profile: LocalProfile; state: LoadState<T> } | null>(null);
  const requestRef = useRef(0);

  const run = useCallback(() => {
    if (!profile) return;
    requestRef.current += 1;
    const request = requestRef.current;
    load(profile)
      .then((data) => {
        if (request === requestRef.current && useAuthStore.getState().profile === profile) {
          setResult({ profile, state: { status: 'ready', data } });
        }
      })
      .catch(() => {
        if (request === requestRef.current && useAuthStore.getState().profile === profile) {
          setResult({
            profile,
            state: { status: 'error', message: 'Không tải được dữ liệu. Vui lòng thử lại.' },
          });
        }
      });
  }, [profile, load]);

  useFocusEffect(
    useCallback(() => {
      run();
      return () => {
        // Không cho lần đọc ở tháng/màn hình cũ ghi đè dữ liệu sau khi sửa.
        requestRef.current += 1;
        setResult(null);
      };
    }, [run]),
  );

  const reload = useCallback(() => {
    setResult(null);
    run();
  }, [run]);

  const refresh = useCallback(() => {
    run();
  }, [run]);

  const state =
    result && result.profile === profile ? result.state : { status: 'loading' as const };
  return { state, reload, refresh };
}
