import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { createRecipient, getRecipientDetail, updateRecipient } from '../api/recipients.api';

import { RecipientFormScreen } from './RecipientFormScreen';

const mockProfile = { dbName: 'giftmate-profile-1.db', serverUserId: null };
const recipientId = '9007199254740993';

jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (select: (state: { profile: typeof mockProfile }) => unknown) =>
    select({ profile: mockProfile }),
}));
jest.mock('@/components/ui/Icon', () => ({ Icon: jest.fn().mockReturnValue(null) }));
jest.mock('@/services/storage/local-db', () => ({ newOperationId: () => 'recipient-form' }));
jest.mock('../api/recipients.api', () => ({
  createRecipient: jest.fn(),
  getRecipientDetail: jest.fn(),
  updateRecipient: jest.fn(),
}));

function showForm(id?: string) {
  return render(
    <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
      <RecipientFormScreen recipientId={id} />
    </SafeAreaInsetsContext.Provider>,
  );
}

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

test('asks for birth year before saving and accepts a blank relationship', async () => {
  jest.mocked(createRecipient).mockResolvedValue('created');
  await showForm();
  await fireEvent.changeText(screen.getByLabelText('Tên hoặc cách gọi'), 'Linh');
  await fireEvent.changeText(screen.getByLabelText('Ngày'), '20');
  await fireEvent.changeText(screen.getByLabelText('Tháng'), '12');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu' }));
  expect(screen.getByText('Hãy nhập đủ ngày, tháng và năm sinh.')).toBeOnTheScreen();
  expect(createRecipient).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText('Năm'), '2000');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
  expect(createRecipient).toHaveBeenCalledWith(
    mockProfile,
    expect.objectContaining({ name: 'Linh', relationship: null, birthYear: '2000' }),
    'recipient-form',
  );
});

test('edits and removes individual values and prompts before writing a changed birthday', async () => {
  jest.mocked(getRecipientDetail).mockResolvedValue({
    id: recipientId,
    name: 'Linh',
    relationship: null,
    gender: null,
    age: 25,
    ageGroup: null,
    birthDay: 20,
    birthMonth: 12,
    birthYear: 2000,
    notes: null,
    likes: ['Sách', 'Nhạc'],
    avoids: [],
    preferences: [],
    occupations: ['Kỹ sư', 'Giáo viên'],
    nextOccasion: null,
  });
  const alert = jest
    .spyOn(Alert, 'alert')
    .mockImplementationOnce((_title, _message, buttons) =>
      buttons?.find(({ text }) => text === 'Hủy')?.onPress?.(),
    )
    .mockImplementationOnce((_title, _message, buttons) =>
      buttons?.find(({ text }) => text === 'Xác nhận và lưu')?.onPress?.(),
    );
  await showForm(recipientId);
  await fireEvent.press(await screen.findByRole('button', { name: 'Sửa Kỹ sư' }));
  await fireEvent.changeText(screen.getByLabelText('Sửa nghề nghiệp'), 'Họa sĩ');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu nghề nghiệp' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Bỏ Giáo viên' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Sửa Sách' }));
  await fireEvent.changeText(screen.getByLabelText('Sửa sở thích'), 'Truyện');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu sở thích' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Bỏ Nhạc' }));
  await fireEvent.changeText(screen.getByLabelText('Ngày'), '21');

  await fireEvent.press(screen.getByRole('button', { name: 'Lưu' }));
  expect(alert).toHaveBeenCalledTimes(1);
  expect(updateRecipient).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu' }));
  expect(updateRecipient).toHaveBeenCalledTimes(1);
  expect(updateRecipient).toHaveBeenCalledWith(
    mockProfile,
    recipientId,
    expect.objectContaining({ birthDay: '21', likes: ['Truyện'], occupations: ['Họa sĩ'] }),
    { day: 20, month: 12, year: 2000 },
  );
});
