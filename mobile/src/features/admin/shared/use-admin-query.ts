import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { useAuthStore } from '@/store/auth.store';
import type { AccountRequest } from '@/types/account';
import { toApiError } from '@/utils/api-error';

export function useAdminSession(): AccountRequest | null {
  const id = useAuthStore((state) =>
    state.user?.role === 'ADMIN' ? state.user.id : undefined,
  );
  const session = useAuthStore((state) => state.getSessionIdentity());
  return useMemo(
    () =>
      id && session !== undefined
        ? { expectedUserId: id, expectedSession: session }
        : null,
    [id, session],
  );
}

export function useAdminQuery<T>(
  load: (session: AccountRequest) => Promise<T>,
) {
  const session = useAdminSession();
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [isFetching, setIsFetching] = useState(true);
  // Giữ dữ liệu khi quay lại cùng màn hình.
  // Ẩn dữ liệu cũ ngay khi đổi bộ lọc hoặc tài khoản.
  const query = useMemo(
    () => ({ session, load, version }),
    [session, load, version],
  );
  const [lastQuery, setLastQuery] = useState<typeof query>();

  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      let isActive = true;
      setIsFetching(true);
      setError('');
      void load(session)
        .then((result) => {
          if (isActive) {
            setData(result);
            setLastQuery(query);
          }
        })
        .catch((reason: unknown) => {
          if (isActive) {
            setData(undefined);
            setLastQuery(query);
            setError(toApiError(reason).message);
          }
        })
        .finally(() => {
          if (isActive) setIsFetching(false);
        });
      return () => {
        isActive = false;
      };
    }, [load, session, query]),
  );

  const reload = () => setVersion((current) => current + 1);
  const isCurrent = lastQuery?.load === load && lastQuery.session === session;
  return {
    data: isCurrent ? data : undefined,
    error: isCurrent ? error : '',
    isLoading: !isCurrent || (isFetching && data === undefined),
    isRefreshing: isCurrent && isFetching && data !== undefined,
    setData,
    reload,
  };
}
