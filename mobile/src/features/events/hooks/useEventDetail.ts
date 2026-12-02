import { useCallback } from 'react';

import type { LocalProfile } from '@/types/local-storage';

import { listReminderRules } from '../../notifications/api/reminders.api';
import type { ReminderRule } from '../../notifications/types/notifications.types';
import { listOccurrenceGifts, listTasks } from '../api/event-detail.api';
import { getEvent, getFocusOccurrence, getOccurrence } from '../api/events.api';
import type { EventRecord, EventTask, GiftIdeaItem, OccurrenceItem } from '../types/events.types';

import { useProfileQuery } from './useProfileQuery';

export interface EventDetailData {
  event: EventRecord;
  occurrence: OccurrenceItem | null;
  tasks: EventTask[];
  gifts: GiftIdeaItem[];
  reminders: ReminderRule[];
}

async function loadDetail(
  profile: LocalProfile,
  eventId: string,
  occurrenceId: string | null,
): Promise<EventDetailData | null> {
  const event = await getEvent(profile, eventId);
  if (!event) return null;
  const picked = occurrenceId ? await getOccurrence(profile, occurrenceId) : null;
  const occurrence =
    picked && picked.eventId === eventId ? picked : await getFocusOccurrence(profile, eventId);
  const reminders = await listReminderRules(profile, eventId);
  if (!occurrence) {
    return {
      event,
      occurrence,
      tasks: [],
      gifts: [],
      reminders,
    };
  }
  const [tasks, gifts] = await Promise.all([
    listTasks(profile, occurrence.id),
    listOccurrenceGifts(profile, occurrence.id),
  ]);
  return { event, occurrence, tasks, gifts, reminders };
}

export function useEventDetail(eventId: string, occurrenceId: string | null) {
  const load = useCallback(
    (profile: LocalProfile) => loadDetail(profile, eventId, occurrenceId),
    [eventId, occurrenceId],
  );
  return useProfileQuery(load);
}
