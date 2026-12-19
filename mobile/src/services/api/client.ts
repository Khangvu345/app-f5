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
    expectedSession?: number;
    skipSession?: boolean;
    sessionCredentials?: SessionCredentials;
    sessionRetried?: boolean;
    gatewayRetried?: boolean;
  }
}

interface SessionHandlers {
  currentGeneration: () => number;
  credentials: () => Promise<SessionCredentials | null>;
  refresh: (credentials: SessionCredentials) => Promise<SessionCredentials | null>;
  invalidate: (credentials: SessionCredentials) => Promise<void>;
}

let sessionHandlers: SessionHandlers | undefined;
export function setSessionHandlers(handlers: SessionHandlers) {
  sessionHandlers = handlers;
}

function sessionChanged() {
  return new ApiError(
    'Phiên đăng nhập đã thay đổi. Vui lòng thử lại.',
    undefined,
    'SESSION_CHANGED',
  );
}

export function isBearerRejection(error: ApiError) {
  return error.status === 401 && error.code === 'UNAUTHENTICATED';
}

export const apiClient = axios.create({
  baseURL: env.apiBaseUrl,
  timeout: env.apiTimeoutMs,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
});

apiClient.interceptors.request.use(async (config) => {
  if (config.skipSession) return config;
  const generation = sessionHandlers?.currentGeneration();
  const credentials = await sessionHandlers?.credentials();
  if (
    generation !== sessionHandlers?.currentGeneration() ||
    (config.expectedUserId && credentials?.userId !== config.expectedUserId) ||
    (config.expectedSession !== undefined && credentials?.generation !== config.expectedSession) ||
    (config.sessionCredentials && credentials?.generation !== config.sessionCredentials.generation)
  ) {
    throw sessionChanged();
  }
  if (credentials) {
    config.headers.set('Authorization', `Bearer ${credentials.accessToken}`);
    config.sessionCredentials = credentials;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => {
    const credentials = response.config.sessionCredentials;
    if (credentials && credentials.generation !== sessionHandlers?.currentGeneration()) {
      throw sessionChanged();
    }
    return response;
  },
  async (error: unknown) => {
    const failure = toApiError(error);
    const response = axios.isAxiosError(error) ? error.response : undefined;
    const config = axios.isAxiosError(error) ? error.config : undefined;
    const challenge =
      response?.headers['www-authenticate'] ?? response?.headers['WWW-Authenticate'];
    // Older servers used Spring's empty bearer rejection for expired access tokens.
    if (
      failure.status === 401 &&
      !failure.code &&
      typeof challenge === 'string' &&
      /^Bearer\b/i.test(challenge)
    ) {
      failure.code = 'UNAUTHENTICATED';
    }
    const credentials = config?.sessionCredentials;
    if (config && credentials) {
      if (credentials.generation !== sessionHandlers?.currentGeneration()) throw sessionChanged();
      if (failure.status === 401 && failure.code === 'ACCOUNT_INACTIVE') {
        await sessionHandlers?.invalidate(credentials);
      } else if (isBearerRejection(failure)) {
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
    // The gateway may time out while the service wakes up. Never replay a write or
    // retry a domain error such as AI_QUOTA_NOT_CONFIGURED.
    if (
      config?.method === 'get' &&
      !config.signal?.aborted &&
      (failure.status === 502 ||
        failure.status === 504 ||
        (failure.status === 503 && !failure.code))
    ) {
      if (!config.gatewayRetried) {
        return apiClient.request({ ...config, gatewayRetried: true });
      }
      throw new ApiError('Máy chủ chưa sẵn sàng. Hãy thử lại sau ít phút.', failure.status);
    }
    throw failure;
  },
);
