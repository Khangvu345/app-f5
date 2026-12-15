import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { aiApi, type AiQuota } from '@/services/api/ai.api';
import { useAuthStore } from '@/store/auth.store';
import { toApiError } from '@/utils/api-error';

const VIETNAM_UTC_OFFSET = 7 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

function untilVietnamMidnight() {
  return DAY - ((Date.now() + VIETNAM_UTC_OFFSET) % DAY);
}

export function useAiQuota() {
  const id = useAuthStore((state) => (state.user?.role === 'ADMIN' ? undefined : state.user?.id));
  const identity = useAuthStore((state) => state.getSessionIdentity());
  const session = useMemo(
    () => (id && identity !== undefined ? { expectedUserId: id, expectedSession: identity } : null),
    [id, identity],
  );
  const [quota, setQuota] = useState<AiQuota>();
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(!!session);
  const controller = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    if (!session) return;
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setIsLoading(true);
    setError('');
    try {
      const response = await aiApi.quota(session, request.signal);
      if (!request.signal.aborted) setQuota(response);
    } catch (reason) {
      if (request.signal.aborted) return;
      setQuota(undefined);
      const failure = toApiError(reason);
      setError(
        failure.code === 'AI_QUOTA_NOT_CONFIGURED'
          ? 'Gói của bạn chưa được cấu hình hạn mức AI.'
          : failure.message,
      );
    } finally {
      if (!request.signal.aborted) setIsLoading(false);
    }
  }, [session]);

  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      let timer: ReturnType<typeof setTimeout>;
      const schedule = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          void refresh();
          schedule();
        }, untilVietnamMidnight());
      };
      void refresh();
      schedule();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state !== 'active') return;
        void refresh();
        schedule();
      });
      return () => {
        clearTimeout(timer);
        subscription.remove();
        controller.current?.abort();
      };
    }, [refresh, session]),
  );

  return { quota, error, isLoading, refresh };
}
