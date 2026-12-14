import type { AuthResponse, LoginPayload, RegisterPayload, User } from '@/types/auth';

import { apiClient } from './client';

export const authApi = {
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
