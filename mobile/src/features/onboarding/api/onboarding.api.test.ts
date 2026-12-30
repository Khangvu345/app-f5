import {
  getReminderTrialRemaining,
  saveReminderRules,
} from '@/features/notifications/api/reminders.api';
import { readLocalAccountSettings } from '@/services/storage/local-storage';
import type { LocalProfile } from '@/types/local-storage';

import { saveDefaultReminders } from './onboarding.api';

// Luồng lưu người nhận và dịp được kiểm thử trên SQLite thật trong onboarding.integration.test.ts.
jest.mock('@/features/notifications/api/reminders.api', () => ({
  getReminderTrialRemaining: jest.fn(),
  saveReminderRules: jest.fn(),
}));
jest.mock('@/services/storage/local-storage', () => ({ readLocalAccountSettings: jest.fn() }));

const PROFILE = { dbName: 'profile-1.db' } as unknown as LocalProfile;

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(readLocalAccountSettings).mockResolvedValue({
    timezone: 'Asia/Ho_Chi_Minh',
    language: 'vi',
    currency: 'VND',
    notificationPrivacy: true,
    remindersEnabled: true,
    reminderTime: '08:00',
  });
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
