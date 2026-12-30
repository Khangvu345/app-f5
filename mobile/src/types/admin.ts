import type { User } from '@/types/auth';

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

export interface AiStatsFilter {
  from?: string;
  to?: string;
  model?: string;
}

export interface LogFilters extends AiStatsFilter {
  errorCode?: string;
  productId?: string;
  requestId?: string;
  status?: AiStatus;
}

export type AiStatus =
  'QUEUED' | 'GENERATED' | 'PARTIAL' | 'EMPTY' | 'FAILED';

export interface AiRates {
  model: string;
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
}

export interface AiPrice extends AiRates {
  id: string;
  effectiveAt: string;
  createdBy: string;
}

export interface AiConfig {
  model?: string;
  current?: AiPrice;
  history: AiPrice[];
}

export interface AiCost {
  model: string;
  price?: AiPrice;
  totalCostUsd: number;
  unpricedRequests: number;
  requests: number;
}

export interface AiStats extends Omit<AiCost, 'price'> {
  statDate: string;
  queuedRequests: number;
  generatedRequests: number;
  partialRequests: number;
  emptyRequests: number;
  failedRequests: number;
  totalTokensIn: number;
  totalTokensOut: number;
}

export interface AiLog {
  id: string;
  operation:
    | 'AI_REQUEST'
    | 'AI_FALLBACK'
    | 'PRODUCT_READ'
    | 'PRODUCT_CREATE'
    | 'PRODUCT_UPDATE'
    | 'PRODUCT_DELETE';
  outcome: 'SUCCESS' | 'FAILURE' | 'PENDING';
  createdAt: string;
  completedAt?: string;
  buildSha: string;
  catalogVersion: string;
  fallbackUsed?: boolean;
  requestId?: string;
  productId?: string;
  errorCode?: string;
  status?: AiStatus;
  model?: string;
  tokenInput?: number;
  tokenOutput?: number;
  costUsd?: number;
  price?: AiPrice;
  planType?: User['planType'];
  requestsPerDay?: number;
  suggestionsPerRequest?: number;
}

export interface ProductInput {
  title: string;
  priceVnd: number;
  purchaseUrl?: string;
  storeAddress?: string;
  imageUrl?: string;
  category?: string;
  description?: string;
  tags?: string[];
}

export interface Product extends ProductInput {
  productId: string;
  version: number;
  active: boolean;
  catalogVersion: string;
}

export interface CategoryCount {
  name: string;
  count: number;
}

export interface ProductPage extends Page<Product> {
  categories: CategoryCount[];
}

export interface ProductPatch extends Partial<ProductInput> {
  expectedVersion: number;
}

export type LimitKey =
  | 'recipient_limit'
  | 'ai_requests_per_day'
  | 'ai_suggestions_per_request'
  | 'active_gift_ideas';

export interface LimitValue {
  limitKey: LimitKey;
  limitValue: number | null;
}

export interface PlanLimit extends LimitValue {
  planType: User['planType'];
  unit?: string | null;
}

export interface AdminUser extends Pick<
  User,
  'id' | 'email' | 'displayName' | 'planType'
> {
  role: 'USER' | 'ADMIN';
  status: 'ACTIVE' | 'DISABLED' | 'DELETED';
}
