import type { AuthResponse, LoginPayload, RegisterPayload, User } from '@/types/auth';

import { apiClient } from './client';

export const authApi = {
  login: async (payload: LoginPayload) =>
    (await apiClient.post<AuthResponse>('/auth/login', payload, { skipSession: true })).data,

  register: async (payload: RegisterPayload) =>
    (await apiClient.post<AuthResponse>('/auth/register', payload, { skipSession: true })).data,

  provider: async (provider: 'google' | 'apple', idToken: string, nonce?: string) =>
    (
      await apiClient.post<AuthResponse>(
        `/auth/oauth/${provider}`,
        { idToken, ...(nonce ? { nonce } : {}) },
        { skipSession: true },
      )
    ).data,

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
