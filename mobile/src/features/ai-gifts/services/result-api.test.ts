import { apiClient } from '@/services/api/client';

import { preferNew } from './result-api';
import { productHistory, type ResultSession } from './result-storage';
import type { GiftResult, ProductSuggestion } from './suggestions';

jest.mock('@/services/api/client', () => ({ apiClient: { get: jest.fn() } }));
jest.mock('./result-storage', () => ({
  productHistory: jest.fn(),
  isGiven: (_history: unknown, p: ProductSuggestion) => p.productId === '7',
}));
const session = {
  expectedSession: 1,
  expectedUserId: '81',
  profile: { dbName: 'qa', serverUserId: '81' },
} as ResultSession;
const product = (id: string): ProductSuggestion => ({
  requestId: '9',
  suggestionId: id,
  productId: id,
  productVersion: 1,
  position: 1,
  title: 'Món ' + id,
  priceVnd: 42,
  storeAddress: 'Cửa hàng QA',
  reason: 'Trong ngân sách',
});
const result: GiftResult = {
  status: 'GENERATED',
  requestId: '9',
  catalogVersion: '1',
  suggestions: ['7', '2', '3'].map(product),
  nextCursor: '9.1',
  quota: {
    planType: 'FREE',
    requestsPerDay: 2,
    requestsUsedToday: 1,
    requestsRemainingToday: 1,
    suggestionsPerRequest: 3,
    quotaDate: '2026-12-15',
  },
};
it('tìm hết món mới trong cùng yêu cầu trước khi lặp món đã thấy hoặc đã tặng', async () => {
  jest
    .mocked(productHistory)
    .mockResolvedValue({ seen: new Set(['2', '3']), given: new Set(), names: new Set() });
  const get = jest.mocked(apiClient.get);
  get
    .mockResolvedValueOnce({ data: { items: ['3', '4', '5'].map(product), nextCursor: '9.2' } })
    .mockResolvedValueOnce({ data: { items: [product('6')] } });
  const selected = await preferNew(session, '1', result, new AbortController().signal);
  expect(selected.suggestions.map((p) => p.productId)).toEqual(['4', '5', '6']);
  expect(get).toHaveBeenCalledTimes(2);
  for (const [index, cursor] of ['9.1', '9.2'].entries()) {
    expect(get).toHaveBeenNthCalledWith(
      index + 1,
      '/ai/requests/9/candidates',
      expect.objectContaining({ params: { cursor } }),
    );
  }
  const repeated = await preferNew(
    session,
    '1',
    { ...result, nextCursor: undefined },
    new AbortController().signal,
  );
  expect(repeated.suggestions.map((p) => p.productId)).toEqual(['2', '3', '7']);
  const empty = await preferNew(
    session,
    '1',
    { ...result, nextCursor: undefined, suggestions: [] },
    new AbortController().signal,
  );
  expect(empty.suggestions).toEqual([]);
});
