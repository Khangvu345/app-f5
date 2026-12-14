import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Text } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { TextField } from '@/components/ui/TextField';
import { adminApi } from '@/services/api/admin.api';
import { useAuthStore } from '@/store/auth.store';
import type { AccountRequest } from '@/types/account';
import { toApiError } from '@/utils/api-error';

import { AdminScreen, adminStyles, QueryState } from '../shared/AdminScreen';
import { useAdminQuery } from '../shared/use-admin-query';

import { validatePeriod, vietnamDay } from './admin-dates';

export function AdminDashboard() {
  const [filter, setFilter] = useState(() => {
    const today = vietnamDay();
    return { from: today, to: today, model: '' };
  });
  const [applied, setApplied] = useState(filter);
  const [validation, setValidation] = useState('');
  const load = useCallback(
    (session: AccountRequest) =>
      adminApi.stats(session, {
        from: applied.from || undefined,
        to: applied.to || undefined,
        model: applied.model.trim() || undefined,
      }),
    [applied],
  );
  const stats = useAdminQuery(load);
  const logout = useAuthStore((state) => state.logout);

  const apply = () => {
    const error = validatePeriod(filter.from, filter.to);
    setValidation(error);
    if (!error) setApplied({ ...filter });
  };

  const openLogs = (from = applied.from, to = applied.to, model = applied.model.trim()) => {
    router.push({ pathname: '/admin/logs', params: { from, to, model } });
  };

  return (
    <AdminScreen title="Quản trị GiftMate" isHome>
      <Button title="Nhật ký vận hành" variant="secondary" onPress={() => openLogs()} />
      <Button
        title="Danh mục sản phẩm"
        variant="secondary"
        onPress={() => router.push('/admin/products')}
      />
      <Button title="Hạn mức AI" variant="secondary" onPress={() => router.push('/admin/limits')} />
      <Button
        title="Gói tài khoản"
        variant="secondary"
        onPress={() => router.push('/admin/users')}
      />

      <Card style={adminStyles.panel}>
        <Text style={adminStyles.heading}>Thống kê AI theo ngày Việt Nam</Text>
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
        {validation ? (
          <Text accessibilityRole="alert" style={adminStyles.error}>
            {validation}
          </Text>
        ) : null}
        <Button title="Xem thống kê" onPress={apply} />
      </Card>
      <QueryState isLoading={stats.isLoading} error={stats.error} onRetry={stats.reload} />
      {!stats.isLoading && !stats.error && stats.data?.length === 0 ? (
        <Text style={adminStyles.muted}>Chưa có hoạt động AI trong khoảng thời gian này.</Text>
      ) : null}
      {!stats.isLoading && !stats.error
        ? stats.data?.map((row) => (
            <Card key={JSON.stringify([row.statDate, row.model])} style={adminStyles.panel}>
              <Text style={adminStyles.heading}>
                {row.statDate} · {row.model}
              </Text>
              <Text style={adminStyles.text}>Lượt đã tính {row.requests}</Text>
              <Text style={adminStyles.text}>
                Đang chờ {row.queuedRequests} · Hoàn tất {row.generatedRequests} · Một phần{' '}
                {row.partialRequests}
              </Text>
              <Text style={adminStyles.text}>
                Rỗng {row.emptyRequests} · Lỗi {row.failedRequests}
              </Text>
              <Text style={adminStyles.text}>
                Token vào {row.totalTokensIn} · Token ra {row.totalTokensOut} · {row.totalCostCents}{' '}
                cent
              </Text>
              <Button
                title="Xem nhật ký ngày này"
                variant="secondary"
                onPress={() => openLogs(row.statDate, row.statDate, row.model)}
              />
            </Card>
          ))
        : null}

      <Button
        title="Đăng xuất"
        variant="danger"
        onPress={() => {
          void logout().then(
            () => router.replace('/login'),
            (error: unknown) => {
              router.replace('/login');
              Alert.alert('Đăng xuất quản trị', toApiError(error).message);
            },
          );
        }}
      />
    </AdminScreen>
  );
}
