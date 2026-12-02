import type { User } from '@/types/auth';

import { apiClient } from './client';

export interface AccountExport {
  user: User & { role: 'USER' | 'ADMIN'; status: 'ACTIVE' | 'DISABLED' | 'DELETED' };
  settings: { displayName: string; planType: User['planType'] };
  exportedAt: string;
}

export const accountApi = {
  async updateDisplayName(owner: string, displayName: string) {
    return (await apiClient.patch<User>('/users/me', { displayName }, { expectedUserId: owner }))
      .data;
  },

  async changePassword(owner: string, currentPassword: string, newPassword: string) {
    await apiClient.patch(
      '/users/me/password',
      { currentPassword, newPassword },
      { expectedUserId: owner },
    );
  },

  async exportAccount(owner: string) {
    return (
      await apiClient.get<AccountExport>('/users/me/export', {
        expectedUserId: owner,
        params: { format: 'json' },
      })
    ).data;
  },

  async deleteAccount(owner: string, password: string, deletionSecret: string) {
    const response = await apiClient.delete('/users/me', {
      expectedUserId: owner,
      data: { password, deletionSecret },
    });
    if (response.status !== 204) throw new Error('Máy chủ chưa xác nhận xóa tài khoản.');
  },

  async deletionCompleted(deletionSecret: string) {
    return (
      (
        await apiClient.post<{ deleted: boolean }>(
          '/users/deletion-status',
          { deletionSecret },
          { skipSession: true },
        )
      ).data.deleted === true
    );
  },
};
