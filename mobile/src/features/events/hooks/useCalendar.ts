import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { useAuthStore } from '@/store/auth.store';
import type { LocalProfile } from '@/types/local-storage';

import { listOccurrencesInMonth } from '../api/events.api';
import type { OccurrenceItem } from '../types/events.types';

import { useProfileQuery } from './useProfileQuery';

// Chỉ chuyển lịch một lần khi quay lại tab, không dùng chung giữa các hồ sơ.
const pendingDates = new WeakMap<LocalProfile, string>();

export function focusMovedDate(profile: LocalProfile, date: string) {
  pendingDates.set(profile, date);
}

export function useMovedDate(onMove: (date: string) => void) {
  const profile = useAuthStore((state) => state.profile);
  useFocusEffect(
    useCallback(() => {
      if (!profile) return;
      const date = pendingDates.get(profile);
      if (!date) return;
      pendingDates.delete(profile);
      onMove(date);
    }, [profile, onMove]),
  );
}

export function groupByDate(items: readonly OccurrenceItem[]): Record<string, OccurrenceItem[]> {
  const grouped: Record<string, OccurrenceItem[]> = {};
  for (const item of items) {
    grouped[item.date] = [...(grouped[item.date] ?? []), item];
  }
  return grouped;
}

export function useCalendarMonth(year: number, month: number) {
  const load = useCallback(
    (profile: LocalProfile) => listOccurrencesInMonth(profile, year, month),
    [year, month],
  );
  return useProfileQuery(load);
}
