import type { AccountRequest } from '@/types/account';
import type {
  AdminUser,
  AiConfig,
  AiCost,
  AiLog,
  AiRates,
  AiStats,
  AiStatsFilter,
  LimitValue,
  LogFilters,
  Page,
  PlanLimit,
  Product,
  ProductInput,
  ProductPage,
  ProductPatch,
} from '@/types/admin';
import type { User } from '@/types/auth';

import { apiClient } from './client';

export const adminApi = {
  async config(session: AccountRequest) {
    return (await apiClient.get<AiConfig>('/admin/ai/config', session)).data;
  },
  async updateConfig(session: AccountRequest, body: AiRates) {
    return (
      await apiClient.patch<AiConfig>('/admin/ai/config', body, session)
    ).data;
  },
  async costs(session: AccountRequest, month: string, model?: string) {
    const params = { month, model };
    return (
      await apiClient.get<AiCost[]>('/admin/ai/costs', { ...session, params })
    ).data;
  },
  async stats(session: AccountRequest, params: AiStatsFilter) {
    return (
      await apiClient.get<AiStats[]>('/admin/ai/stats', {
        ...session,
        params,
      })
    ).data;
  },
  async logs(session: AccountRequest, page: number, filters: LogFilters) {
    const params = { ...filters, page };
    return (
      await apiClient.get<Page<AiLog>>('/admin/ai/logs', {
        ...session,
        params,
      })
    ).data;
  },
  async log(session: AccountRequest, id: string) {
    return (await apiClient.get<AiLog>(`/admin/ai/logs/${id}`, session)).data;
  },
  async products(
    session: AccountRequest,
    page: number,
    search: string,
    active: boolean,
    category?: string,
  ) {
    // Bỏ category để xem tất cả. Chuỗi rỗng dành cho sản phẩm chưa phân loại.
    const params = { page, search: search || undefined, active, category };
    return (
      await apiClient.get<ProductPage>('/admin/products', {
        ...session,
        params,
      })
    ).data;
  },
  async product(session: AccountRequest, id: string) {
    return (await apiClient.get<Product>(`/admin/products/${id}`, session))
      .data;
  },
  async createProduct(session: AccountRequest, payload: ProductInput) {
    return (
      await apiClient.post<Product>('/admin/products', payload, session)
    ).data;
  },
  async updateProduct(
    session: AccountRequest,
    id: string,
    payload: ProductPatch,
  ) {
    return (
      await apiClient.patch<Product>(
        `/admin/products/${id}`,
        payload,
        session,
      )
    ).data;
  },
  async stopProduct(
    session: AccountRequest,
    id: string,
    expectedVersion: number,
  ) {
    await apiClient.delete(`/admin/products/${id}`, {
      ...session,
      params: { expectedVersion },
    });
  },
  async limits(session: AccountRequest) {
    return (await apiClient.get<PlanLimit[]>('/admin/plan-limits', session))
      .data;
  },
  async updateLimits(session: AccountRequest, limits: LimitValue[]) {
    const body = { planType: 'PREMIUM', limits };
    return (
      await apiClient.patch<PlanLimit[]>('/admin/plan-limits', body, session)
    ).data;
  },
  async users(session: AccountRequest, page: number, search: string) {
    const params = { page, search: search || undefined, role: 'USER' };
    return (
      await apiClient.get<Page<AdminUser>>('/admin/users', {
        ...session,
        params,
      })
    ).data;
  },
  async updateUserPlan(
    session: AccountRequest,
    id: string,
    planType: User['planType'],
  ) {
    return (
      await apiClient.patch<AdminUser>(
        `/admin/users/${id}/plan`,
        { planType },
        session,
      )
    ).data;
  },
};
