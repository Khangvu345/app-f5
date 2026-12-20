import type { AuthResponse, LoginPayload, RegisterPayload, User } from '@/types/auth';

import { apiClient } from './client';

export const authApi = {
  requestPasswordReset: async (email: string) => {
    await apiClient.post('/auth/forgot-password', { email }, { skipSession: true });
  },

  resetPassword: async (email: string, code: string, newPassword: string) => {
    const payload = { email, code, newPassword };
    await apiClient.post('/auth/reset-password', payload, { skipSession: true });
  },

  login: async (payload: LoginPayload) =>
    (await apiClient.post<AuthResponse>('/auth/login', payload, { skipSession: true })).data,

  register: async (payload: RegisterPayload) =>
    (await apiClient.post<AuthResponse>('/auth/register', payload, { skipSession: true })).data,

  googleConfig: async () =>
    (
      await apiClient.get<{ webClientId: string }>('/auth/oauth/google/config', {
        skipSession: true,
      })
    ).data,

  google: async (idToken: string) =>
    (await apiClient.post<AuthResponse>('/auth/oauth/google', { idToken }, { skipSession: true }))
      .data,

  me: async (expectedUserId: string, expectedSession: number) =>
    (await apiClient.get<User>('/users/me', { expectedUserId, expectedSession })).data,

  refresh: async (refreshToken: string) =>
    (await apiClient.post<AuthResponse>('/auth/refresh', { refreshToken }, { skipSession: true }))
      .data,

  logout: async (accessToken: string, refreshToken: string) => {
    await apiClient.post(
      '/auth/logout',
      { refreshToken },
      { skipSession: true, headers: { Authorization: `Bearer ${accessToken}` } },
    );
  },
};
