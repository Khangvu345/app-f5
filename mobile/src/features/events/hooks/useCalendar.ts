import { useCallback, useRef } from 'react';

import type { LocalProfile } from '@/types/local-storage';

import { listOccurrencesBetween, listOccurrencesInMonth } from '../api/events.api';
import type { OccurrenceItem } from '../types/events.types';
import { formatYmd, parseYmd, todayVn } from '../utils/dates';

import { useProfileQuery } from './useProfileQuery';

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

/** Số năm tối đa nhìn trước, để sự kiện lặp không sinh lần diễn ra vô hạn. */
const MAX_YEARS_AHEAD = 10;

export interface UpcomingData {
  today: string;
  items: OccurrenceItem[];
  /** Danh sách đã tải đến hết năm này. */
  throughYear: number;
  hasMore: boolean;
}

/** Các lần diễn ra từ hôm nay đến hết năm sau, không phụ thuộc tháng đang xem; tải thêm từng năm. */
export function useUpcomingOccurrences() {
  // Giữ `load` ổn định khi tải thêm để danh sách đang hiện không bị xóa.
  const yearsAhead = useRef(1);
  const load = useCallback(async (profile: LocalProfile): Promise<UpcomingData> => {
    const today = todayVn();
    const ahead = yearsAhead.current;
    const throughYear = parseYmd(today).year + ahead;
    const items = await listOccurrencesBetween(profile, today, formatYmd(throughYear, 12, 31));
    return { today, items, throughYear, hasMore: ahead < MAX_YEARS_AHEAD };
  }, []);
  const { state, reload, refresh } = useProfileQuery(load);

  const loadMore = useCallback(() => {
    yearsAhead.current = Math.min(yearsAhead.current + 1, MAX_YEARS_AHEAD);
    refresh();
  }, [refresh]);

  return { state, reload, loadMore };
}
