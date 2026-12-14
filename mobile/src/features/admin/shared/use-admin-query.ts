import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { useAuthStore } from '@/store/auth.store';
import type { AccountRequest } from '@/types/account';
import { toApiError } from '@/utils/api-error';

export function useAdminSession(): AccountRequest | null {
  const id = useAuthStore((state) => (state.user?.role === 'ADMIN' ? state.user.id : undefined));
  const session = useAuthStore((state) => state.getSessionIdentity());
  return useMemo(
    () => (id && session !== undefined ? { expectedUserId: id, expectedSession: session } : null),
    [id, session],
  );
}

export function useAdminQuery<T>(load: (session: AccountRequest) => Promise<T>) {
  const session = useAdminSession();
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      let isActive = true;
      if (version > 0) setData(undefined);
      setIsLoading(true);
      setError('');
      void load(session)
        .then((result) => {
          if (isActive) setData(result);
        })
        .catch((reason: unknown) => {
          if (isActive) setError(toApiError(reason).message);
        })
        .finally(() => {
          if (isActive) setIsLoading(false);
        });
      return () => {
        isActive = false;
      };
    }, [load, session, version]),
  );

  const reload = () => setVersion((current) => current + 1);
  return { data, setData, error, isLoading, reload };
}
