import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import type { RecipientDetail } from '@/features/recipients/types/recipients.types';

import { resolveProposal } from '../services/result-storage';
import type { GiftDraft } from '../services/suggestions';

import { ProfileAdditions } from './ProfileAdditions';

jest.mock('../services/result-storage', () => ({
  currentSession: () => ({ profile: { dbName: 'qa.db' } }),
  recipientOccasions: async () => [],
  proposals: async () => [{ field: 'name', value: 'QA mới' }],
  resolveProposal: jest.fn(),
}));
afterEach(() => jest.restoreAllMocks());
test('M05 so sánh tên cũ và mới, hủy hộp thoại rồi giữ giá trị cũ', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await render(
    <ProfileAdditions
      person={{ id: '1', name: 'QA cũ' } as RecipientDetail}
      draft={{} as GiftDraft}
      change={jest.fn()}
      reload={jest.fn()}
    />,
  );
  await screen.findByText('Hiện tại · QA cũ');
  expect(screen.getByText('Đề xuất · QA mới')).toBeTruthy();
  await fireEvent.press(screen.getByText('Dùng giá trị mới'));
  expect(alert.mock.calls[0][2]?.map((b) => b.text)).toEqual(['Hủy', 'Xác nhận']);
  expect(resolveProposal).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Giữ giá trị hiện tại'));
  expect(resolveProposal).toHaveBeenCalledWith(
    expect.anything(),
    '1',
    { field: 'name', value: 'QA mới' },
    false,
  );
});
