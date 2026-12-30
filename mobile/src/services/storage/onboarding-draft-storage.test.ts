import * as SecureStore from 'expo-secure-store';

import type { LocalProfile } from '@/types/local-storage';
import type { OnboardingDraft } from '@/types/onboarding-draft';

import { linkedGuestProfiles } from './local-storage';
import {
  clearOnboardingDraft,
  readOnboardingDraft,
  saveOnboardingDraft,
} from './onboarding-draft-storage';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('./local-db', () => ({ newOperationId: (prefix: string) => `${prefix}-new` }));
jest.mock('./local-storage', () => ({ linkedGuestProfiles: jest.fn() }));

const GUEST: LocalProfile = { dbName: 'giftmate-profile-1.db', serverUserId: null };
const OTHER: LocalProfile = { dbName: 'giftmate-profile-2.db', serverUserId: null };
const ACCOUNT: LocalProfile = { dbName: 'giftmate-profile-3.db', serverUserId: '42' };

const DRAFT: OnboardingDraft = {
  name: 'Mẹ',
  relationship: 'FAMILY',
  occasion: null,
  knownBirthDay: '',
  knownBirthMonth: '',
  knownBirthYear: '',
  recipientId: null,
  recipientOperationId: 'op-r',
  eventOperationId: 'op-e',
};

let store: Record<string, string>;

beforeEach(() => {
  jest.resetAllMocks();
  store = {};
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => store[key] ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => {
    store[key] = value;
  });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => {
    delete store[key];
  });
  jest.mocked(linkedGuestProfiles).mockResolvedValue([]);
});

test('keys each draft by profile with a SecureStore-safe key', async () => {
  await saveOnboardingDraft(GUEST, DRAFT);

  const [key] = jest.mocked(SecureStore.setItemAsync).mock.calls[0];
  expect(key).toBe('onboarding_draft_v2.giftmate-profile-1.db');
  expect(key).toMatch(/^[A-Za-z0-9._-]+$/);
});

test('a profile cannot read or clear another profile draft', async () => {
  await saveOnboardingDraft(GUEST, DRAFT);

  expect(await readOnboardingDraft(OTHER)).toBeNull();
  await clearOnboardingDraft(OTHER);
  expect(await readOnboardingDraft(GUEST)).toEqual(DRAFT);

  await clearOnboardingDraft(GUEST);
  expect(await readOnboardingDraft(GUEST)).toBeNull();
});

test('treats broken or unreadable draft data as no draft', async () => {
  store['onboarding_draft_v2.giftmate-profile-1.db'] = '{not json';
  expect(await readOnboardingDraft(GUEST)).toBeNull();

  jest.mocked(SecureStore.getItemAsync).mockRejectedValue(new Error('locked'));
  expect(await readOnboardingDraft(GUEST)).toBeNull();
});

test('moves a guest draft to the account it was merged into, with the new recipient ID', async () => {
  await saveOnboardingDraft(GUEST, { ...DRAFT, recipientId: '7' });
  jest
    .mocked(linkedGuestProfiles)
    .mockResolvedValue([{ dbName: GUEST.dbName, recipientIds: { '7': '12' } }]);

  expect(await readOnboardingDraft(ACCOUNT)).toEqual({ ...DRAFT, recipientId: '12' });
  expect(await readOnboardingDraft(GUEST)).toBeNull();
});

test('an old device-wide draft goes to the guest profile only, then the old key is removed', async () => {
  store.onboarding_draft_v1 = JSON.stringify({ name: 'Bố', relationship: null, occasion: null });

  expect(await readOnboardingDraft(ACCOUNT)).toBeNull();
  const moved = await readOnboardingDraft(GUEST);

  expect(moved).toMatchObject({ name: 'Bố', recipientId: null, knownBirthDay: '' });
  expect(store.onboarding_draft_v1).toBeUndefined();
  expect(await readOnboardingDraft(GUEST)).toEqual(moved);
});
