import type {
  AccountExport,
  AccountRequest,
  AccountSettings,
  ChangePasswordPayload,
  DeleteAccountPayload,
} from '@/types/account';
import type { User } from '@/types/auth';

import { apiClient } from './client';

export const accountApi = {
  me: async (account: AccountRequest) => (await apiClient.get<User>('/users/me', account)).data,

  updateMe: async (account: AccountRequest, displayName: string) =>
    (await apiClient.patch<User>('/users/me', { displayName }, account)).data,

  settings: async (account: AccountRequest) =>
    (await apiClient.get<AccountSettings>('/users/me/settings', account)).data,

  changePassword: async (account: AccountRequest, data: ChangePasswordPayload): Promise<void> => {
    await apiClient.patch('/users/me/password', data, account);
  },

  exportMe: async (account: AccountRequest) =>
    (
      await apiClient.get<AccountExport>('/users/me/export', {
        ...account,
        params: { format: 'json' },
      })
    ).data,

  deleteMe: async (account: AccountRequest, data: DeleteAccountPayload) =>
    (await apiClient.delete('/users/me', { ...account, data })).status,

  deletionStatus: async (deletionSecret: string) =>
    (
      await apiClient.post<{ deleted: boolean }>(
        '/users/deletion-status',
        { deletionSecret },
        { skipSession: true, timeout: 3000 },
      )
    ).data.deleted === true,
};
