import * as SecureStore from 'expo-secure-store';

import { clearOnboardingDraftsFor, onboardingDraftKey } from './onboarding-draft-cleanup';

jest.mock('expo-secure-store', () => ({
  deleteItemAsync: jest.fn(async () => undefined),
}));

const deleteItem = SecureStore.deleteItemAsync as jest.Mock;

beforeEach(() => deleteItem.mockClear());

test('xóa nháp của đúng các hồ sơ được truyền vào và không đụng hồ sơ khác', async () => {
  await clearOnboardingDraftsFor(['giftmate-profile-2.db', 'giftmate-profile-7.db']);

  expect(deleteItem.mock.calls).toEqual([
    [onboardingDraftKey('giftmate-profile-2.db')],
    [onboardingDraftKey('giftmate-profile-7.db')],
  ]);
  expect(deleteItem).toHaveBeenCalledTimes(2);
});

test('khóa nháp khớp với khóa mà kho nháp đang dùng', () => {
  expect(onboardingDraftKey('giftmate-profile-2.db')).toBe(
    'onboarding_draft_v2.giftmate-profile-2.db',
  );
});

test('lỗi khi xóa được ném ra để luồng xóa tài khoản thử lại', async () => {
  deleteItem.mockRejectedValueOnce(new Error('keystore busy'));
  await expect(clearOnboardingDraftsFor(['giftmate-profile-2.db'])).rejects.toThrow(
    'keystore busy',
  );
});
