import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { findDuplicateGifts } from '@/services/storage/gifts';

import { createGivenGift, createIdea, transitionGift } from '../api/gifts.api';
import { useGift } from '../hooks/useGift';
import type { Gift } from '../types/gifts.types';

import { GiftDetailScreen } from './GiftDetailScreen';
import { GiftFormScreen } from './GiftFormScreen';
import { GivenGiftScreen } from './GivenGiftScreen';

const mockProfile = { dbName: 'giftmate-profile-1.db', serverUserId: '101' };
const gift: Gift = {
  id: '10',
  recipientId: '9007199254740993',
  recipientName: 'Mai',
  occurrenceId: null,
  occasionTitle: null,
  occasionDate: null,
  name: 'Hoa',
  category: 'Trang trí',
  source: 'MANUAL',
  status: 'PURCHASED',
  productUrl: null,
  estimatedAmountX100: null,
  actualAmountX100: null,
  purchasedOn: '2026-12-01',
  givenOn: null,
  reaction: null,
  note: null,
  followUpPromptedAt: null,
  followUpDismissedAt: null,
};

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: jest.fn(),
  useFocusEffect: jest.fn(),
}));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (select: (state: { profile: typeof mockProfile }) => unknown) =>
    select({ profile: mockProfile }),
}));
jest.mock('@/components/ui/Icon', () => ({ Icon: jest.fn().mockReturnValue(null) }));
jest.mock('@/services/storage/gifts', () => ({ findDuplicateGifts: jest.fn() }));
jest.mock('../api/gifts.api', () => ({
  createGivenGift: jest.fn(),
  createIdea: jest.fn(),
  listGifts: jest.fn().mockResolvedValue([]),
  transitionGift: jest.fn(),
}));
jest.mock('../hooks/useGift', () => ({ useGift: jest.fn() }));
jest.mock('../hooks/useGiftFormOptions', () => ({
  useGiftFormOptions: () => ({
    recipients: [{ id: '9007199254740993', name: 'Mai' }],
    occurrences: [],
  }),
}));

function showGift(record: Gift | null) {
  jest.mocked(useGift).mockReturnValue({
    gift: record,
    isLoading: false,
    errorMessage: null,
    reload: jest.fn(),
  });
}

function view(child: React.ReactNode) {
  return render(
    <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
      {child}
    </SafeAreaInsetsContext.Provider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useLocalSearchParams).mockReturnValue({ recipientId: gift.recipientId });
  jest.mocked(findDuplicateGifts).mockResolvedValue([]);
  showGift(null);
});

afterEach(() => jest.restoreAllMocks());

test('an idea cannot be recorded as given from its collection details or a direct route', async () => {
  showGift({ ...gift, status: 'IDEA', purchasedOn: null });
  jest.mocked(useLocalSearchParams).mockReturnValue({ id: gift.id, giftId: gift.id });
  const detail = await view(<GiftDetailScreen />);
  expect(screen.queryByRole('button', { name: 'Ghi nhận đã tặng' })).toBeNull();
  await detail.unmount();

  await view(<GivenGiftScreen />);
  expect(screen.queryByRole('button', { name: /Lưu – đánh dấu/ })).toBeNull();
  expect(transitionGift).not.toHaveBeenCalled();
});

test('the recording form for a selected gift only offers the purchase step', async () => {
  showGift({ ...gift, status: 'SELECTED', purchasedOn: null });
  jest.mocked(useLocalSearchParams).mockReturnValue({ giftId: gift.id });
  await view(<GivenGiftScreen />);
  expect(screen.queryByRole('button', { name: 'Lưu – đánh dấu đã tặng' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu – đánh dấu đã mua' }));
  expect(transitionGift).toHaveBeenCalledWith(
    mockProfile,
    gift.id,
    expect.objectContaining({ to: 'PURCHASED' }),
  );
  expect(findDuplicateGifts).not.toHaveBeenCalled();
});

test('the recording form checks an existing gift by recipient, name and category before giving', async () => {
  showGift(gift);
  jest.mocked(useLocalSearchParams).mockReturnValue({ giftId: gift.id });
  jest.mocked(findDuplicateGifts).mockResolvedValue([{ name: 'Hoa', givenOn: '2024-12-01' }]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await view(<GivenGiftScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu – đánh dấu đã tặng' }));
  expect(findDuplicateGifts).toHaveBeenCalledWith(
    mockProfile,
    gift.recipientId,
    gift.name,
    gift.category,
    gift.id,
  );
  expect(alert).toHaveBeenCalledWith(
    'Đã từng tặng món này',
    'Hoa · 2024-12-01',
    expect.any(Array),
    expect.any(Object),
  );
  expect(transitionGift).not.toHaveBeenCalled();
  await act(() =>
    alert.mock.calls[0]?.[2]?.find((action) => action.text === 'Tiếp tục')?.onPress?.(),
  );
  expect(transitionGift).toHaveBeenCalledTimes(1);
  expect(transitionGift).toHaveBeenCalledWith(
    mockProfile,
    gift.id,
    expect.objectContaining({ to: 'GIVEN' }),
  );
  expect(router.back).toHaveBeenCalledTimes(1);
});

test.each([
  { Component: GivenGiftScreen, button: 'Lưu – đánh dấu đã tặng', save: createGivenGift },
  { Component: GiftFormScreen, button: 'Lưu ý tưởng', save: createIdea },
])(
  '$button waits for duplicate confirmation, keeping the draft when cancelled',
  async ({ Component, button, save }) => {
    jest.mocked(findDuplicateGifts).mockResolvedValue([{ name: 'Hoa', givenOn: '2024-12-01' }]);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await view(<Component />);
    await fireEvent.changeText(screen.getByLabelText(/Tên món quà/), 'Hoa');
    const pressSave = () => fireEvent.press(screen.getByRole('button', { name: button }));
    await pressSave();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(findDuplicateGifts).toHaveBeenCalledWith(
      mockProfile,
      gift.recipientId,
      'Hoa',
      '',
      undefined,
    );
    expect(save).not.toHaveBeenCalled();
    await act(() => alert.mock.calls[0]?.[2]?.find((action) => action.text === 'Hủy')?.onPress?.());
    expect(save).not.toHaveBeenCalled();
    expect(router.back).not.toHaveBeenCalled();
    await pressSave();
    await act(() =>
      alert.mock.calls[1]?.[2]?.find((action) => action.text === 'Tiếp tục')?.onPress?.(),
    );
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(
      mockProfile,
      expect.objectContaining({ recipientId: gift.recipientId, name: 'Hoa' }),
      expect.any(String),
    );
  },
);
