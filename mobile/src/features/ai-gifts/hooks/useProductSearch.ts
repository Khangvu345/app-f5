import { randomUUID } from 'expo-crypto';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { getRecipientDetail, listRecipientItems } from '@/features/recipients/api/recipients.api';
import {
  RELATIONSHIP_LABELS,
  type Relationship,
  type RecipientDetail,
  type RecipientListItem,
} from '@/features/recipients/types/recipients.types';
import { useAuthStore } from '@/store/auth.store';
import { toApiError } from '@/utils/api-error';

import { preferNew } from '../services/result-api';
import {
  birthParts,
  currentSession,
  rememberResult,
  resolveProposal,
  resultDestination,
  type ProfileConflict,
} from '../services/result-storage';
import {
  buildCriteria,
  initialDraft,
  requestProducts,
  type Criteria,
  type GiftDraft,
  type GiftResult,
} from '../services/suggestions';

function confirmChange(name: string, change: ProfileConflict) {
  const labels = {
    name: 'Tên',
    birth: 'Ngày sinh',
    relationship: 'Quan hệ',
    occupations: 'Nghề nghiệp',
  };
  const value =
    change.field === 'occupations'
      ? change.values.join(', ')
      : change.field === 'relationship'
        ? RELATIONSHIP_LABELS[change.value as Relationship]
        : change.value;
  return new Promise<boolean>((resolve) => {
    Alert.alert(
      `Cập nhật hồ sơ của ${name}?`,
      `${labels[change.field]} mới: ${value}`,
      [
        { text: 'Giữ giá trị hiện tại', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Xác nhận', onPress: () => resolve(true) },
      ],
      { cancelable: false },
    );
  });
}

export function useProductSearch(refresh: () => Promise<void>) {
  const profile = useAuthStore((state) => state.profile);
  const [people, setPeople] = useState<RecipientListItem[]>();
  const [person, setPerson] = useState<RecipientDetail | null>(null);
  const [draft, setDraft] = useState<GiftDraft>();
  const [isBusy, setBusy] = useState(false);
  const [result, setResult] = useState<GiftResult>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState<string>();
  const sent = useRef<{ key: string; criteria: Criteria } | null>(null);
  const active = useRef<AbortController | null>(null);
  const version = useRef(0);
  const stopRequest = useCallback(() => {
    const controller = active.current;
    if (!controller) return false;
    active.current = null;
    controller.abort();
    setBusy(false);
    return true;
  }, []);
  const cancel = useCallback(() => {
    // Máy chủ có thể đã trừ lượt trước khi phản hồi đến điện thoại.
    if (stopRequest()) void refresh();
  }, [refresh, stopRequest]);
  const reset = useCallback(() => {
    cancel();
    setRetry(undefined);
    setError('');
    setResult(undefined);
  }, [cancel]);

  useFocusEffect(
    useCallback(() => {
      let isLive = true;
      if (profile) {
        void listRecipientItems(profile)
          .then((items) => {
            if (!isLive) return;
            setPeople(items);
            if (person && !items.some((item) => item.id === person.id)) {
              reset();
              setPerson(null);
              setDraft(undefined);
            }
          })
          .catch(() => {
            if (isLive) setError('Không đọc được danh sách người nhận trên máy.');
          });
      }
      return () => {
        isLive = false;
        version.current++;
        // Khi quay lại, useAiQuota tự đọc hạn mức của phiên đang mở.
        stopRequest();
      };
    }, [profile, person, reset, stopRequest]),
  );

  async function choose(id: string) {
    if (!profile) return;
    const request = ++version.current;
    reset();
    setDraft(undefined);
    try {
      const detail = await getRecipientDetail(profile, id);
      if (request !== version.current) return;
      if (!detail) throw new Error();
      setPerson(detail);
      setDraft(initialDraft(detail));
    } catch {
      if (request === version.current) setError('Không đọc được hồ sơ. Chọn lại người nhận.');
    }
  }

  function change(next: Partial<GiftDraft>) {
    reset();
    setDraft((current) => (current ? { ...current, ...next } : undefined));
  }

  async function submit(key?: string) {
    if (active.current || !profile || !person || !draft) return;
    const state = useAuthStore.getState();
    const expectedSession = state.getSessionIdentity();
    if (expectedSession === undefined || !state.user || state.profile !== profile) return;
    let criteria;
    try {
      if (draft.proposedBirth?.trim()) birthParts(draft.proposedBirth);
      criteria = buildCriteria(person, draft);
    } catch (problem) {
      setError(toApiError(problem).message);
      return;
    }
    const controller = new AbortController();
    const requestKey = key ?? randomUUID();
    active.current = controller;
    setBusy(true);
    setError('');
    setResult(undefined);
    setRetry(undefined);
    const isLive = () =>
      !controller.signal.aborted &&
      active.current === controller &&
      useAuthStore.getState().getSessionIdentity() === expectedSession;
    try {
      if (sent.current?.key === requestKey) criteria = sent.current.criteria;
      else {
        const confirmed = await getRecipientDetail(profile, person.id);
        if (!isLive()) return;
        if (!confirmed) throw new Error('Người nhận đã được xóa.');
        criteria = buildCriteria(confirmed, draft);
        sent.current = { key: requestKey, criteria };
      }
      const response = await requestProducts(
        criteria,
        requestKey,
        { expectedUserId: state.user.id, expectedSession },
        controller.signal,
      );
      if (!isLive()) return;
      if (response.suggestions.length && ['GENERATED', 'PARTIAL'].includes(response.status)) {
        const session = currentSession();
        const selected = await preferNew(session, person.id, response, controller.signal);
        if (!isLive()) return;
        const conflicts = await rememberResult(
          session,
          resultDestination(person, draft),
          draft,
          selected,
          isLive,
        );
        for (const conflict of conflicts) {
          if (!isLive()) return;
          const shouldAccept = await confirmChange(person.name, conflict);
          if (!isLive()) return;
          await resolveProposal(session, person.id, conflict, shouldAccept);
        }
        if (isLive()) setResult(selected);
      } else setResult(response);
    } catch (problem) {
      if (!isLive()) return;
      const failure = toApiError(problem);
      setError(failure.message);
      if (
        !failure.status ||
        failure.code === 'NETWORK_ERROR' ||
        failure.code === 'REQUEST_IN_PROGRESS'
      ) {
        setRetry(requestKey);
      }
    } finally {
      if (isLive()) {
        active.current = null;
        setBusy(false);
        void refresh();
      }
    }
  }
  return { people, person, draft, isBusy, error, result, retry, choose, change, submit, cancel };
}
