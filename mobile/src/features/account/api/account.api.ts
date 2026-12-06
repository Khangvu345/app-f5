import { apiClient } from '@/services/api/client';

import type { ChangePasswordPayload, UpdateProfilePayload } from '../types/account.types';

export const accountApi = {
  updateProfile: async (payload: UpdateProfilePayload) => {
    await apiClient.patch('/users/me', payload);
  },

  changePassword: async (payload: ChangePasswordPayload) => {
    await apiClient.patch('/users/me/password', payload);
  },
};
