import { createEvent } from '@/features/events/api/events.api';
import { createRecipient } from '@/features/recipients/api/recipients.api';
import { queryFirst } from '@/services/storage/local-db';
import type { LocalProfile } from '@/types/local-storage';

import { EMPTY_OCCASION } from '../utils/onboardingDraft';

import { hasExistingData, saveOnboarding } from './onboarding.api';

jest.mock('@/features/events/api/events.api', () => ({ createEvent: jest.fn() }));
jest.mock('@/features/recipients/api/recipients.api', () => ({ createRecipient: jest.fn() }));
jest.mock('@/services/storage/local-db', () => ({ queryFirst: jest.fn() }));

const PROFILE = { dbName: 'profile-1.db' } as unknown as LocalProfile;
const RECIPIENT = { name: 'Mẹ', relationship: 'FAMILY' as const };
const OCCASION = { ...EMPTY_OCCASION, day: '3', month: '11' };

beforeEach(() => {
  jest.mocked(createRecipient).mockReset();
  jest.mocked(createEvent).mockReset();
  jest.mocked(queryFirst).mockReset();
});

test('creates only the recipient when the occasion step is skipped', async () => {
  jest.mocked(createRecipient).mockResolvedValue('created');

  const result = await saveOnboarding(PROFILE, RECIPIENT, null);

  expect(result).toEqual({ status: 'saved', eventTitle: null });
  expect(createEvent).not.toHaveBeenCalled();
});

test('links the new occasion to the recipient that was just created', async () => {
  jest.mocked(createRecipient).mockResolvedValue('created');
  jest.mocked(queryFirst).mockResolvedValue({ id: '12' });
  jest
    .mocked(createEvent)
    .mockResolvedValue({ status: 'created', eventId: '5', isReminderSaved: true });

  const result = await saveOnboarding(PROFILE, RECIPIENT, OCCASION);

  expect(result).toEqual({ status: 'saved', eventTitle: 'Sinh nhật Mẹ' });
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
