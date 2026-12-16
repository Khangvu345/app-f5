import { apiClient } from '@/services/api/client';
import type { AccountRequest } from '@/types/account';

import { isGiven, productHistory, type ResultSession } from './result-storage';
import type { GiftResult, ProductSuggestion } from './suggestions';

export function historyPage(session: AccountRequest, page: number) {
  return apiClient
    .get<{ items: GiftResult[]; total: number }>('/ai/requests', {
      expectedUserId: session.expectedUserId,
      expectedSession: session.expectedSession,
      params: { page, size: 20 },
    })
    .then((r) => r.data);
}
export function historyDetail(session: AccountRequest, id: string) {
  return apiClient
    .get<GiftResult>(`/ai/requests/${id}`, {
      expectedUserId: session.expectedUserId,
      expectedSession: session.expectedSession,
    })
    .then((r) => r.data);
}
export function sendFeedback(session: AccountRequest, id: string, reason?: string) {
  return apiClient.post(`/ai/suggestions/${id}/feedback`, reason ? { reason } : {}, {
    expectedUserId: session.expectedUserId,
    expectedSession: session.expectedSession,
  });
}
export async function preferNew(
  session: ResultSession,
  recipient: string,
  result: GiftResult,
  signal: AbortSignal,
): Promise<GiftResult> {
  const history = await productHistory(session.profile, recipient);
  const limit = result.quota.suggestionsPerRequest;
  const fresh: ProductSuggestion[] = [],
    seen: ProductSuggestion[] = [],
    gifted: ProductSuggestion[] = [];
  const ids = new Set<string>();
  function collect(items: ProductSuggestion[]) {
    for (const p of items) {
      if (
        ids.has(p.productId) ||
        p.requestId !== result.requestId ||
        !p.title?.trim() ||
        !(p.priceVnd > 0) ||
        (!p.storeAddress?.trim() && !p.purchaseUrl?.startsWith('https://'))
      ) {
        continue;
      }
      ids.add(p.productId);
      if (isGiven(history, p)) gifted.push(p);
      else if (history.seen.has(p.productId)) seen.push(p);
      else fresh.push(p);
    }
  }
  collect(result.suggestions);
  let cursor = result.nextCursor;
  const used = new Set<string>();
  while (cursor && fresh.length < limit && !used.has(cursor)) {
    used.add(cursor);
    const page = await apiClient.get<{ items: ProductSuggestion[]; nextCursor?: string }>(
      `/ai/requests/${result.requestId}/candidates`,
      {
        expectedUserId: session.expectedUserId,
        expectedSession: session.expectedSession,
        params: { cursor },
        signal,
      },
    );
    collect(page.data.items);
    cursor = page.data.nextCursor;
  }
  return { ...result, suggestions: [...fresh, ...seen, ...gifted].slice(0, limit) };
}
