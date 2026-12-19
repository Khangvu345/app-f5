import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  readLocalAccountSettings,
  saveLocalAccountSettings,
} from '@/services/storage/local-storage';
import { useAuthStore } from '@/store/auth.store';

import { getNotificationPermission } from '../api/notification.permission';
import {
  getNextReminderDays,
  getReminderEventInfo,
  getReminderTrialRemaining,
  listKnownReminderDays,
  listReminderRules,
  refreshProfileReminderPrivacy,
  saveReminderRules,
  snoozeNextReminder,
} from '../api/reminders.api';
import type {
  ReminderDays,
  ReminderEventInfo,
  SaveRemindersOutcome,
  SnoozeOption,
  SnoozeResult,
} from '../types/notifications.types';
import { DEFAULT_REMINDER_TIME, isValidReminderTime, REMINDER_DAYS } from '../utils/reminderTime';

type LoadStatus = 'loading' | 'ready' | 'error';
export type SaveNotice = SaveRemindersOutcome | 'selection-limit' | 'error' | null;

const GUEST_DEFAULT_DAYS: readonly ReminderDays[] = [0];

function sortDays(days: readonly ReminderDays[]): ReminderDays[] {
  return REMINDER_DAYS.filter((day) => days.includes(day));
}

export function useReminderSettings(eventId: string) {
  const profile = useAuthStore((state) => state.profile);
  const [privacy, setPrivacy] = useState<{ profile: typeof profile; isPrivate: boolean }>();
  const isPrivate = privacy?.profile === profile ? privacy.isPrivate : true;
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [info, setInfo] = useState<ReminderEventInfo | null>(null);
  const [knownDays, setKnownDays] = useState<ReminderDays[]>([]);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [nextDays, setNextDays] = useState<number | null>(null);
  const [isEnabled, setEnabled] = useState(true);
  const [isGloballyEnabled, setGloballyEnabled] = useState(true);
  const [days, setDays] = useState<ReminderDays[]>([]);
  const [time, setTime] = useState(DEFAULT_REMINDER_TIME);
  const [isSaving, setSaving] = useState(false);
  const [notice, setNotice] = useState<SaveNotice>(null);
  const [snoozeResult, setSnoozeResult] = useState<SnoozeResult | null>(null);
  const [isSaved, setSaved] = useState(false);

  const fetchSettings = useCallback(async () => {
    if (!profile) return null;

    const [eventInfo, rules, known, quota, next, settings] = await Promise.all([
      getReminderEventInfo(profile, eventId),
      listReminderRules(profile, eventId),
      listKnownReminderDays(profile, eventId),
      getReminderTrialRemaining(profile),
      getNextReminderDays(profile, eventId),
      readLocalAccountSettings(profile),
    ]);

    return { profile, eventInfo, rules, known, quota, next, settings };
  }, [profile, eventId]);

  const apply = useCallback((data: Awaited<ReturnType<typeof fetchSettings>>) => {
    if (!data) return;

    const { profile: owner, eventInfo, rules, known, quota, next, settings } = data;

    if (!eventInfo) {
      setStatus('error');
      return;
    }

    setInfo(eventInfo);
    setKnownDays(known);
    setRemaining(quota);
    setNextDays(next);
    setPrivacy({ profile: owner, isPrivate: settings.notificationPrivacy });
    setGloballyEnabled(settings.remindersEnabled);

    if (rules.length > 0) {
      setEnabled(rules.some((rule) => rule.isEnabled));
      setDays(sortDays(rules.map((rule) => rule.daysBefore)));
      setTime(rules[0].reminderTime);
    } else {
      setEnabled(true);
      setDays(
        sortDays(
          owner.serverUserId === null
            ? GUEST_DEFAULT_DAYS.slice(0, quota ?? GUEST_DEFAULT_DAYS.length)
            : REMINDER_DAYS,
        ),
      );
      setTime(settings.reminderTime || DEFAULT_REMINDER_TIME);
    }

    setStatus('ready');
  }, []);

  const load = useCallback(async () => {
    try {
      apply(await fetchSettings());
    } catch {
      setStatus('error');
    }
  }, [apply, fetchSettings]);

  const reload = useCallback(async () => {
    setStatus('loading');
    await load();
  }, [load]);

  useEffect(() => {
    let isActive = true;

    fetchSettings()
      .then((data) => {
        if (isActive) apply(data);
      })
      .catch(() => {
        if (isActive) setStatus('error');
      });

    return () => {
      isActive = false;
    };
  }, [fetchSettings, apply]);

  const newDaysCount = useMemo(
    () => days.filter((day) => !knownDays.includes(day)).length,
    [days, knownDays],
  );

  const isTrialExhausted = remaining === 0;
  const isSelectionFull = remaining !== null && newDaysCount >= remaining;
  const isTimeValid = isValidReminderTime(time);

  const toggleDay = useCallback(
    (day: ReminderDays) => {
      setSaved(false);

      if (days.includes(day)) {
        setNotice(null);
        setDays(days.filter((item) => item !== day));
      } else if (!knownDays.includes(day) && isSelectionFull) {
        setNotice(isTrialExhausted ? 'limit-reached' : 'selection-limit');
      } else {
        setNotice(null);
        setDays(sortDays([...days, day]));
      }
    },
    [days, knownDays, isSelectionFull, isTrialExhausted],
  );

  const save = useCallback(async (): Promise<boolean> => {
    if (!profile || profile !== useAuthStore.getState().profile || !isTimeValid) {
      return false;
    }

    setSaving(true);
    setNotice(null);

    try {
      const result = await saveReminderRules(
        profile,
        eventId,
        days.map((daysBefore) => ({
          daysBefore,
          reminderTime: time,
          isEnabled,
        })),
        { isPrivate },
      );

      if (profile !== useAuthStore.getState().profile) return false;

      setNotice(result.outcome);
      setSaved(result.outcome === 'saved');

      await load();

      return result.outcome === 'saved' && profile === useAuthStore.getState().profile;
    } catch {
      setNotice('error');
      return false;
    } finally {
      setSaving(false);
    }
  }, [profile, eventId, days, time, isEnabled, isPrivate, isTimeValid, load]);

  const hasPermissionToSave = useCallback(async (): Promise<boolean> => {
    if (!isGloballyEnabled || !isEnabled || days.length === 0) {
      return true;
    }

    try {
      return (await getNotificationPermission()).status === 'granted';
    } catch {
      return false;
    }
  }, [isGloballyEnabled, isEnabled, days.length]);

  const snooze = useCallback(
    async (option: SnoozeOption) => {
      if (!profile || profile !== useAuthStore.getState().profile) return;

      try {
        setSnoozeResult(await snoozeNextReminder(profile, eventId, option, { isPrivate }));
        setNextDays(await getNextReminderDays(profile, eventId));
      } catch {
        setSnoozeResult('unavailable');
      }
    },
    [profile, eventId, isPrivate],
  );

  const setPrivate = useCallback(
    async (value: boolean) => {
      if (!profile || profile !== useAuthStore.getState().profile) return;

      setNotice(null);

      try {
        await saveLocalAccountSettings(profile, {
          notificationPrivacy: value,
        });

        if (profile !== useAuthStore.getState().profile) return;

        setPrivacy({ profile, isPrivate: value });

        await refreshProfileReminderPrivacy(profile, value);

        if (profile !== useAuthStore.getState().profile) return;

        setNotice(null);
      } catch {
        if (profile === useAuthStore.getState().profile) {
          setNotice('error');
        }
      }
    },
    [profile],
  );

  return {
    status,
    info,
    isEnabled,
    isGloballyEnabled,
    days,
    time,
    isTimeValid,
    isSaving,
    isSaved,
    isPrivate,
    isTrialExhausted,
    notice,
    nextDays,
    snoozeResult,
    setEnabled: (value: boolean) => {
      setSaved(false);
      setEnabled(value);
    },
    setTime: (value: string) => {
      setSaved(false);
      setTime(value);
    },
    setPrivate,
    toggleDay,
    save,
    hasPermissionToSave,
    snooze,
    reload,
  };
}
