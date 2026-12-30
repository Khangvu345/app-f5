import type { AccountRequest } from '@/types/account';
import type { User } from '@/types/auth';

import { apiClient } from './client';

export interface AiQuota {
  planType: User['planType'];
  requestsUsedToday: number;
  requestsPerDay: number;
  requestsRemainingToday: number;
  suggestionsPerRequest: number;
  quotaDate: string;
}

export const aiApi = {
  async quota(session: AccountRequest, signal?: AbortSignal) {
    return (await apiClient.get<AiQuota>('/ai/quota', { ...session, signal })).data;
  },
};
