import * as SecureStore from 'expo-secure-store';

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

beforeEach(() => {
  jest.resetAllMocks();
});

test('stores the draft on the device without touching the database', async () => {
  const draft = { name: 'Mẹ', relationship: 'FAMILY' as const, occasion: null };

  await saveOnboardingDraft(draft);

  expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
    'onboarding_draft_v1',
    JSON.stringify(draft),
  );
});

test('reads back the saved draft', async () => {
  const draft = { name: 'Mẹ', relationship: null, occasion: null };
  jest.mocked(SecureStore.getItemAsync).mockResolvedValue(JSON.stringify(draft));

  expect(await readOnboardingDraft()).toEqual(draft);
});

test('treats broken or unreadable draft data as no draft', async () => {
  jest.mocked(SecureStore.getItemAsync).mockResolvedValue('{not json');
  expect(await readOnboardingDraft()).toBeNull();

  jest.mocked(SecureStore.getItemAsync).mockRejectedValue(new Error('locked'));
  expect(await readOnboardingDraft()).toBeNull();
});

test('clears the stored draft', async () => {
  await clearOnboardingDraft();

  expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('onboarding_draft_v1');
});
