import {
  RELATIONSHIP_LABELS,
  type RecipientDetail,
  type Relationship,
} from '@/features/recipients/types/recipients.types';
import type { AiQuota } from '@/services/api/ai.api';
import { apiClient } from '@/services/api/client';
import type { AccountRequest } from '@/types/account';

export interface GiftDraft {
  proposedName?: string;
  proposedBirth?: string;
  proposedRelationship?: Relationship;
  occasion: string;
  occurrenceId?: string | null;
  minimum: string;
  maximum: string;
  instruction: string;
  interests: string[];
  occupations: string[];
  avoid: string[];
}

export interface ProductSuggestion {
  requestId: string;
  suggestionId: string;
  productId: string;
  productVersion: number;
  position: number;
  title: string;
  priceVnd: number;
  imageUrl?: string;
  purchaseUrl?: string;
  storeAddress?: string;
  reason: string;
  caution?: string;
  category?: string;
}

export interface GiftResult {
  requestId: string;
  catalogVersion: string;
  status: 'GENERATED' | 'PARTIAL' | 'EMPTY' | 'FAILED' | 'QUEUED';
  nextCursor?: string;
  createdAt?: string;
  suggestions: ProductSuggestion[];
  quota: AiQuota;
}

// Giữ cách viết của thẻ đầu tiên để hiển thị, so khớp theo cùng quy tắc với backend.
export function selectionTags(tags: string[]) {
  const unique = new Map<string, string>();
  for (const tag of tags) {
    const value = tag.normalize('NFC').trim().replace(/\s+/g, ' ');
    const key = value.toLowerCase();
    if (value && !unique.has(key)) unique.set(key, value);
  }
  return [...unique.values()];
}

export function initialDraft(person: RecipientDetail): GiftDraft {
  return {
    occasion: person.nextOccasion?.label ?? '',
    occurrenceId: person.nextOccasion?.occurrenceId ?? null,
    minimum: '',
    maximum: '',
    instruction: '',
    interests: selectionTags(person.likes),
    occupations: selectionTags(person.occupations ?? []),
    avoid: selectionTags(person.avoids),
  };
}

function price(input: string) {
  const raw = input.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(raw)) return NaN;
  return Number(raw.replace(/\./g, ''));
}

export function buildCriteria(person: RecipientDetail | null, draft: GiftDraft) {
  if (!person) throw new Error('Chọn người nhận quà.');
  const occasion = draft.occasion.trim();
  if (!occasion) throw new Error('Nhập dịp tặng quà.');
  const budgetMin = draft.minimum.trim() ? price(draft.minimum) : 0;
  const budgetMax = price(draft.maximum);
  if (!Number.isSafeInteger(budgetMax) || budgetMax <= 0) {
    throw new Error('Nhập mức tối đa lớn hơn 0 đồng.');
  }
  if (!Number.isSafeInteger(budgetMin) || budgetMin < 0 || budgetMin > budgetMax) {
    throw new Error('Mức tối thiểu phải từ 0 đến mức tối đa.');
  }
  const instruction = draft.instruction.trim();
  const avoid = selectionTags(draft.avoid);
  const excluded = new Set(avoid.map((tag) => tag.toLowerCase()));
  const allowed = (tag: string) => !excluded.has(tag.toLowerCase());
  // Không trải toàn bộ hồ sơ vào request. ID và ngày sinh chỉ được dùng trên thiết bị.
  return {
    occasion,
    budgetMin,
    budgetMax,
    ...(person.age !== null && person.age >= 0 ? { age: person.age } : {}),
    ...(person.relationship ? { relationship: RELATIONSHIP_LABELS[person.relationship] } : {}),
    interests: selectionTags(draft.interests).filter(allowed),
    occupations: selectionTags(draft.occupations).filter(allowed),
    avoid,
    ...(instruction ? { additionalInstruction: instruction } : {}),
  };
}

export type Criteria = ReturnType<typeof buildCriteria>;

export async function requestProducts(
  criteria: Criteria,
  key: string,
  session: AccountRequest,
  signal: AbortSignal,
) {
  const response = await apiClient.post<GiftResult>('/ai/suggestions', criteria, {
    ...session,
    signal,
    headers: { 'Idempotency-Key': key },
    timeout: 25000,
  });
  return response.data;
}
