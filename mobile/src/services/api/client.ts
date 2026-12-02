import axios from 'axios';

import { env } from '@/config/env';
import { ApiError, toApiError } from '@/utils/api-error';

export interface SessionCredentials {
  generation: number;
  revision: number;
  userId: string;
  accessToken: string;
}

declare module 'axios' {
  interface AxiosRequestConfig {
    expectedUserId?: string;
    skipSession?: boolean;
    sessionCredentials?: SessionCredentials;
    sessionRetried?: boolean;
  }
}

interface SessionHandlers {
  credentials: () => Promise<SessionCredentials | null>;
  refresh: (credentials: SessionCredentials) => Promise<SessionCredentials | null>;
  invalidate: (credentials: SessionCredentials) => Promise<void>;
}

let sessionHandlers: SessionHandlers | undefined;
export function setSessionHandlers(handlers: SessionHandlers) {
  sessionHandlers = handlers;
}

export const apiClient = axios.create({
  baseURL: env.apiBaseUrl,
  timeout: env.apiTimeoutMs,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
});

apiClient.interceptors.request.use(async (config) => {
  if (config.skipSession) return config;
  const credentials = await sessionHandlers?.credentials();
  if (
    (config.expectedUserId && credentials?.userId !== config.expectedUserId) ||
    (config.sessionCredentials && credentials?.generation !== config.sessionCredentials.generation)
  ) {
    throw new ApiError(
      'Phiên đăng nhập đã thay đổi. Vui lòng thử lại.',
      undefined,
      'SESSION_CHANGED',
    );
  }
  if (credentials) {
    config.headers.set('Authorization', `Bearer ${credentials.accessToken}`);
    config.sessionCredentials = credentials;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    const failure = toApiError(error);
    const config = axios.isAxiosError(error) ? error.config : undefined;
    const credentials = config?.sessionCredentials;
    if (config && credentials && failure.status === 401) {
      if (failure.code === 'ACCOUNT_INACTIVE') {
        await sessionHandlers?.invalidate(credentials);
      } else if (!failure.code) {
        // Spring's bearer-token rejection is a bare 401. Operation errors carry codes.
        // A retry uses the captured generation, so it cannot cross accounts.
        if (config.sessionRetried) {
          await sessionHandlers?.invalidate(credentials);
        } else {
          const updated = await sessionHandlers?.refresh(credentials);
          if (updated) {
            return apiClient.request({
              ...config,
              sessionCredentials: updated,
              sessionRetried: true,
            });
          }
        }
      }
    }
    throw failure;
  },
);
