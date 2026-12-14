import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { TextField } from '@/components/ui/TextField';
import { adminApi } from '@/services/api/admin.api';
import type { AccountRequest } from '@/types/account';

import { AdminScreen, adminStyles, Pagination, QueryState } from '../shared/AdminScreen';
import { useAdminQuery } from '../shared/use-admin-query';

import { endOfVietnamDay, isIsoDay, startOfVietnamDay, validatePeriod } from './admin-dates';

export function AdminLogs() {
  const params = useLocalSearchParams<{ from?: string; to?: string; model?: string }>();
  const [filter, setFilter] = useState({
    from: params.from && isIsoDay(params.from) ? params.from : '',
    to: params.to && isIsoDay(params.to) ? params.to : '',
    model: typeof params.model === 'string' ? params.model : '',
    errorCode: '',
    productId: '',
    requestId: '',
  });
  const [applied, setApplied] = useState(filter);
  const [page, setPage] = useState(0);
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
      }),
    [applied, page],
  );
  const logs = useAdminQuery(load);

  const apply = () => {
    const error = validatePeriod(filter.from, filter.to);
    if (error) return setValidation(error);
    if ([filter.productId, filter.requestId].some((id) => id && !/^\d+$/.test(id.trim()))) {
      return setValidation('Mã sản phẩm và mã yêu cầu phải gồm các chữ số.');
    }
    setValidation('');
    setPage(0);
    setApplied({ ...filter });
  };

  return (
    <AdminScreen title="Nhật ký vận hành">
      <Card style={adminStyles.panel}>
        <TextField
          label="Từ ngày (YYYY-MM-DD)"
          value={filter.from}
          onChangeText={(from) => setFilter({ ...filter, from })}
        />
        <TextField
          label="Đến ngày (YYYY-MM-DD)"
          value={filter.to}
          onChangeText={(to) => setFilter({ ...filter, to })}
        />
        <TextField
          label="Model"
          value={filter.model}
          onChangeText={(model) => setFilter({ ...filter, model })}
        />
        <TextField
          label="Mã lỗi"
          value={filter.errorCode}
          onChangeText={(errorCode) => setFilter({ ...filter, errorCode })}
          autoCapitalize="characters"
        />
        <TextField
          label="Mã sản phẩm"
          value={filter.productId}
          onChangeText={(productId) => setFilter({ ...filter, productId })}
          keyboardType="number-pad"
        />
        <TextField
          label="Mã yêu cầu"
          value={filter.requestId}
          onChangeText={(requestId) => setFilter({ ...filter, requestId })}
          keyboardType="number-pad"
        />
        {validation ? (
          <Text accessibilityRole="alert" style={adminStyles.error}>
            {validation}
          </Text>
        ) : null}
        <Button title="Lọc nhật ký" onPress={apply} />
      </Card>

      <QueryState isLoading={logs.isLoading} error={logs.error} onRetry={logs.reload} />
      {logs.data && !logs.isLoading && !logs.error ? (
        <>
          {logs.data.items.length === 0 ? (
            <Text style={adminStyles.muted}>Không có bản ghi phù hợp.</Text>
          ) : null}
          {logs.data.items.map((log) => (
            <Card key={log.id} style={adminStyles.panel}>
              <Text style={adminStyles.heading}>
                {log.operation} · {log.status ?? log.outcome}
              </Text>
              <Text style={adminStyles.muted}>{log.createdAt}</Text>
              {log.errorCode ? <Text style={adminStyles.error}>{log.errorCode}</Text> : null}
              {log.requestId ? (
                <Text style={adminStyles.text}>Yêu cầu #{log.requestId}</Text>
              ) : null}
              {log.productId ? (
                <Text style={adminStyles.text}>Sản phẩm #{log.productId}</Text>
              ) : null}
              <Button
                title={`Xem bản ghi #${log.id}`}
                variant="secondary"
                onPress={() =>
                  router.push({ pathname: '/admin/logs/[id]', params: { id: log.id } })
                }
              />
            </Card>
          ))}
          <Pagination page={logs.data} onChange={setPage} />
        </>
      ) : null}
    </AdminScreen>
  );
}
