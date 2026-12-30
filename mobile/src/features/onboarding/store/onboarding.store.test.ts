import * as SecureStore from 'expo-secure-store';

import { useOnboardingStore } from './onboarding.store';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
}));

const INITIAL = useOnboardingStore.getState();

beforeEach(() => {
  jest.mocked(SecureStore.getItemAsync).mockReset();
  jest.mocked(SecureStore.setItemAsync).mockReset();
  useOnboardingStore.setState(INITIAL, true);
});

test('reads the completed flag saved on the device', async () => {
  jest.mocked(SecureStore.getItemAsync).mockResolvedValue('1');
  await useOnboardingStore.getState().load();
  expect(useOnboardingStore.getState()).toMatchObject({ isLoaded: true, isCompleted: true });
});

test('treats an unreadable flag as not completed instead of blocking start-up', async () => {
  jest.mocked(SecureStore.getItemAsync).mockRejectedValue(new Error('locked'));
  await useOnboardingStore.getState().load();
  expect(useOnboardingStore.getState()).toMatchObject({ isLoaded: true, isCompleted: false });
});

test('remembers completion so onboarding is not shown again', async () => {
  await useOnboardingStore.getState().complete();
  expect(useOnboardingStore.getState().isCompleted).toBe(true);
  expect(SecureStore.setItemAsync).toHaveBeenCalledWith('onboarding_completed_v1', '1');
});

test('clears the recipient draft, birth date and saved recipient after finishing', () => {
  const store = useOnboardingStore.getState();
  store.setName('Mẹ');
  store.setRelationship('FAMILY');
  store.setBirth({ birthDay: '3', birthMonth: '11', birthYear: '1980' });
  store.setSavedRecipientId('12');
  store.resetDraft();
  expect(useOnboardingStore.getState()).toMatchObject({
    name: '',
    relationship: null,
    birthDay: '',
    birthMonth: '',
    birthYear: '',
    savedRecipientId: null,
  });
});
