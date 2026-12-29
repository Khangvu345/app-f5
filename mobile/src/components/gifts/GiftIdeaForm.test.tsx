import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import { createIdea, findDuplicateGifts } from '@/services/storage/gifts';

import { GiftIdeaForm } from './GiftIdeaForm';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
jest.mock('@/components/ui/Icon', () => ({ Icon: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'gift-key' }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/services/storage/gifts', () => ({
  createIdea: jest.fn(),
  findDuplicateGifts: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

async function showForm(owner: string | null) {
  const done = jest.fn();
  await render(
    <GiftIdeaForm
      profile={{ dbName: 'giftmate-profile-1.db', serverUserId: owner }}
      recipients={[{ id: '9007199254740993', name: 'Mai' }]}
      occasions={[]}
      refresh={async () => {}}
      done={done}
    />,
  );
  await fireEvent.changeText(screen.getByLabelText('Tên món quà'), 'Hoa');
  return done;
}

test('the sixth guest idea offers a working sign-in button', async () => {
  jest.mocked(createIdea).mockResolvedValue('limit-reached');
  const done = await showForm(null);
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu ý tưởng' }));
  await screen.findByText('Bạn đã dùng hết 5 lượt tạo ý tưởng quà.');
  await fireEvent.press(screen.getByRole('button', { name: 'Đăng nhập để tiếp tục' }));
  expect(router.push).toHaveBeenCalledWith('/(auth)/login');
  expect(findDuplicateGifts).not.toHaveBeenCalled();
  expect(done).not.toHaveBeenCalled();
});

test('shows the earlier gift and date; cancelling keeps the draft and continuing saves it once', async () => {
  jest.mocked(findDuplicateGifts).mockResolvedValue([{ name: 'Hoa', givenOn: '2026-12-01' }]);
  jest.mocked(createIdea).mockResolvedValue('created');
  const alert = jest
    .spyOn(Alert, 'alert')
    .mockImplementationOnce((_title, _message, buttons) =>
      buttons?.find((b) => b.text === 'Hủy')?.onPress?.(),
    )
    .mockImplementationOnce((_title, _message, buttons) =>
      buttons?.find((b) => b.text === 'Tiếp tục')?.onPress?.(),
    );
  const done = await showForm('11');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu ý tưởng' }));
  await waitFor(() =>
    expect(alert).toHaveBeenCalledWith(
      'Đã từng tặng món này',
      'Hoa · 2026-12-01',
      expect.any(Array),
      expect.any(Object),
    ),
  );
  expect(createIdea).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu ý tưởng' }));
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
  expect(createIdea).toHaveBeenCalledTimes(1);
  expect(createIdea).toHaveBeenCalledWith(
    expect.anything(),
    'gift-key',
    expect.objectContaining({ recipientId: '9007199254740993', name: 'Hoa' }),
  );
});

test('tìm không dấu, đổi người nhận và không giữ dịp của hồ sơ cũ', async () => {
  jest.mocked(createIdea).mockResolvedValue('created');
  await render(
    <GiftIdeaForm
      profile={{ dbName: 'guest.db', serverUserId: null }}
      recipients={[
        { id: '1', name: 'An' },
        { id: '2', name: 'Đào' },
      ]}
      occasions={[{ id: '4', recipientId: '1', name: 'Sinh nhật' }]}
      refresh={async () => {}}
      done={jest.fn()}
    />,
  );
  await fireEvent.press(screen.getByLabelText('Người nhận'));
  await fireEvent.press(screen.getByText('An'));
  await fireEvent.press(screen.getByLabelText('Dịp tặng'));
  await fireEvent.press(screen.getByText('Sinh nhật'));
  await fireEvent.press(screen.getByLabelText('Người nhận'));
  await fireEvent.changeText(screen.getByLabelText('Tìm người nhận'), 'dao');
  expect(screen.queryByLabelText('An')).toBeNull();
  await fireEvent.press(screen.getByText('Đào'));
  await fireEvent.changeText(screen.getByLabelText('Tên món quà'), 'Sách');
  await fireEvent.changeText(screen.getByLabelText('Giá ước tính (đ)'), '1.250.000');
  await fireEvent.press(screen.getByText('Lưu'));
  expect(createIdea).toHaveBeenCalledWith(
    expect.anything(),
    'gift-key',
    expect.objectContaining({ recipientId: '2', occurrenceId: null, estimated: '1250000' }),
  );
});
