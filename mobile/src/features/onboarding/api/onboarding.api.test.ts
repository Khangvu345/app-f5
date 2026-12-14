import { createEvent } from '@/features/events/api/events.api';
import {
  getReminderTrialRemaining,
  saveReminderRules,
} from '@/features/notifications/api/reminders.api';
import { createRecipient } from '@/features/recipients/api/recipients.api';
import { queryFirst } from '@/services/storage/local-db';
import { readLocalAccountSettings } from '@/services/storage/local-storage';
import type { LocalProfile } from '@/types/local-storage';

import { EMPTY_OCCASION } from '../utils/onboardingDraft';

import { hasExistingData, saveDefaultReminders, saveOnboarding } from './onboarding.api';

jest.mock('@/features/events/api/events.api', () => ({ createEvent: jest.fn() }));
jest.mock('@/features/recipients/api/recipients.api', () => ({ createRecipient: jest.fn() }));
jest.mock('@/features/notifications/api/reminders.api', () => ({
  getReminderTrialRemaining: jest.fn(),
  saveReminderRules: jest.fn(),
}));
jest.mock('@/services/storage/local-db', () => ({ queryFirst: jest.fn() }));
jest.mock('@/services/storage/local-storage', () => ({ readLocalAccountSettings: jest.fn() }));

const PROFILE = { dbName: 'profile-1.db' } as unknown as LocalProfile;
const RECIPIENT = { name: 'Mẹ', relationship: 'FAMILY' as const };
const OCCASION = { ...EMPTY_OCCASION, day: '3', month: '11' };

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(readLocalAccountSettings).mockResolvedValue({
    timezone: 'Asia/Ho_Chi_Minh',
    language: 'vi',
    currency: 'VND',
    notificationPrivacy: true,
  });
});

test('creates only the recipient when the occasion step is skipped', async () => {
  jest.mocked(createRecipient).mockResolvedValue('created');

  const result = await saveOnboarding(PROFILE, RECIPIENT, null);

  expect(result).toEqual({ status: 'saved', eventTitle: null, eventId: null });
  expect(createEvent).not.toHaveBeenCalled();
});

test('links the new occasion to the recipient that was just created', async () => {
  jest.mocked(createRecipient).mockResolvedValue('created');
  jest.mocked(queryFirst).mockResolvedValue({ id: '12' });
  jest.mocked(createEvent).mockResolvedValue({ status: 'created', eventId: '5' });

  const result = await saveOnboarding(PROFILE, RECIPIENT, OCCASION);

  expect(result).toEqual({ status: 'saved', eventTitle: 'Sinh nhật Mẹ', eventId: '5' });
  expect(jest.mocked(createEvent).mock.calls[0]?.[1]).toMatchObject({
    recipientIds: ['12'],
    primaryRecipientId: '12',
    day: 3,
    month: 11,
  });
});

test('stops when the trial limit is reached', async () => {
  jest.mocked(createRecipient).mockResolvedValue('limit-reached');

  expect(await saveOnboarding(PROFILE, RECIPIENT, OCCASION)).toEqual({ status: 'limit-reached' });
  expect(createEvent).not.toHaveBeenCalled();
});

test('reports existing data when the profile already has recipients or events', async () => {
  jest.mocked(queryFirst).mockResolvedValue({ total: 2 });
  expect(await hasExistingData(PROFILE)).toBe(true);
});

describe('saveDefaultReminders', () => {
  test('sets all five default reminders for an account', async () => {
    jest.mocked(getReminderTrialRemaining).mockResolvedValue(null);

    await saveDefaultReminders(PROFILE, '5');

    const rules = jest.mocked(saveReminderRules).mock.calls[0]?.[2] ?? [];
    expect(rules.map((rule) => rule.daysBefore)).toEqual([14, 7, 3, 1, 0]);
    expect(rules[0]).toMatchObject({ reminderTime: '08:00', isEnabled: true });
    expect(jest.mocked(saveReminderRules).mock.calls[0]?.[3]).toEqual({ isPrivate: true });
  });

  test('uses only the on-the-day reminder for a trial guest', async () => {
    jest.mocked(getReminderTrialRemaining).mockResolvedValue(3);

    await saveDefaultReminders(PROFILE, '5');

    const rules = jest.mocked(saveReminderRules).mock.calls[0]?.[2] ?? [];
    expect(rules.map((rule) => rule.daysBefore)).toEqual([0]);
  });

  test('saves nothing when the guest has no reminder left', async () => {
    jest.mocked(getReminderTrialRemaining).mockResolvedValue(0);

    await saveDefaultReminders(PROFILE, '5');

    expect(saveReminderRules).not.toHaveBeenCalled();
  });
});
