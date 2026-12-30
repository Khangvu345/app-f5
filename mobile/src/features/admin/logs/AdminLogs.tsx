import { useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Text } from 'react-native';

import { Button } from '@/components/ui/Button';
import { adminApi } from '@/services/api/admin.api';
import type { AccountRequest } from '@/types/account';
import type { AiLog } from '@/types/admin';

import {
  endOfVietnamDay,
  isIsoDay,
  startOfVietnamDay,
  validatePeriod,
} from '../operations/admin-dates';
import { AdminScreen, adminStyles, QueryState } from '../shared/AdminScreen';
import { useAdminQuery } from '../shared/use-admin-query';

import { LogFilters, STATUS_FILTERS, type LogFilter } from './LogFilters';
import { LogTimeline } from './LogTimeline';

const recordCount = new Intl.NumberFormat('vi-VN');

export function AdminLogs() {
  const params = useLocalSearchParams<{
    from?: string;
    to?: string;
    model?: string;
    requestId?: string;
    status?: string;
  }>();
  const [filter, setFilter] = useState<LogFilter>({
    from: params.from && isIsoDay(params.from) ? params.from : '',
    to: params.to && isIsoDay(params.to) ? params.to : '',
    model: typeof params.model === 'string' ? params.model : '',
    errorCode: '',
    productId: '',
    requestId: typeof params.requestId === 'string' ? params.requestId : '',
  });
  const [applied, setApplied] = useState(filter);
  const [status, setStatus] = useState(
    () =>
      STATUS_FILTERS.find((option) => option.value === params.status)?.value,
  );
  const [page, setPage] = useState(0);
  const [previousItems, setPreviousItems] = useState<AiLog[]>([]);
  const [validation, setValidation] = useState('');
  const load = useCallback(
    (session: AccountRequest) =>
      adminApi.logs(session, page, {
        from: applied.from ? startOfVietnamDay(applied.from) : undefined,
        to: applied.to ? endOfVietnamDay(applied.to) : undefined,
        model: applied.model.trim() || undefined,
        errorCode: applied.errorCode.trim().toUpperCase() || undefined,
        productId: applied.productId.trim() || undefined,
        requestId: applied.requestId.trim() || undefined,
        status,
      }),
    [applied, page, status],
  );
  const logs = useAdminQuery(load);

  const resetPage = () => {
    setPage(0);
    setPreviousItems([]);
  };
  const apply = (requestOnly = false) => {
    const next = requestOnly
      ? { ...applied, requestId: filter.requestId }
      : filter;
    const error = validatePeriod(next.from, next.to);
    if (error) {
      setValidation(error);
      return false;
    }
    if (
      [next.productId, next.requestId].some(
        (id) => id && !/^\d+$/.test(id.trim()),
      )
    ) {
      setValidation('Mã sản phẩm và mã yêu cầu phải gồm các chữ số.');
      return false;
    }
    setValidation('');
    resetPage();
    setApplied({ ...next });
    return true;
  };

  const currentPage =
    !logs.error && logs.data?.page === page ? logs.data : undefined;
  // Nhật ký mới có thể làm dịch vị trí bản ghi giữa hai lần tải trang.
  const items = useMemo(() => {
    const combinedItems = [...previousItems, ...(currentPage?.items ?? [])];
    return [...new Map(combinedItems.map((log) => [log.id, log])).values()];
  }, [currentPage, previousItems]);
  const hasMore =
    currentPage &&
    (currentPage.page + 1) * currentPage.size < currentPage.total;
  const loadMore = () => {
    if (!hasMore || logs.isLoading) return;
    setPreviousItems(items);
    setPage(page + 1);
  };
  const hasAdvancedFilter = Boolean(
    applied.from ||
    applied.to ||
    applied.model ||
    applied.errorCode ||
    applied.productId,
  );
  return (
    <AdminScreen
      title="Nhật ký hệ thống"
      subtitle={
        logs.data
          ? `${recordCount.format(logs.data.total)} bản ghi`
          : undefined
      }
      hasOwnList
    >
      <LogTimeline
        items={items}
        onRefresh={() => {
          resetPage();
          logs.reload();
        }}
        refreshing={logs.isRefreshing}
        onEndReached={loadMore}
        header={
          <LogFilters
            filter={filter}
            onChange={(next) => {
              setFilter(next);
              setValidation('');
              if (!next.requestId && applied.requestId) {
                resetPage();
                setApplied({ ...applied, requestId: '' });
              }
            }}
            status={status}
            onStatusChange={(next) => {
              if (next === status) return;
              resetPage();
              setStatus(next);
            }}
            hasAdvancedFilter={hasAdvancedFilter}
            validation={validation}
            onApply={apply}
          />
        }
        footer={
          <>
            <QueryState
              isLoading={logs.isLoading}
              error={logs.error}
              onRetry={logs.reload}
            />
            {currentPage && items.length === 0 && !logs.isLoading ? (
              <Text style={adminStyles.muted}>Không có bản ghi phù hợp.</Text>
            ) : null}
            {hasMore && !logs.isLoading ? (
              <Button
                title="Tải thêm nhật ký"
                variant="secondary"
                onPress={loadMore}
              />
            ) : null}
          </>
        }
      />
    </AdminScreen>
  );
}
