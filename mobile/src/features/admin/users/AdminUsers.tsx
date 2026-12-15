import { useCallback, useState } from 'react';
import { Alert, Text } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { TextField } from '@/components/ui/TextField';
import { adminApi } from '@/services/api/admin.api';
import type { AccountRequest } from '@/types/account';
import type { AdminUser } from '@/types/admin';
import { toApiError } from '@/utils/api-error';

import { AdminScreen, adminStyles, Pagination, QueryState } from '../shared/AdminScreen';
import { useAdminQuery, useAdminSession } from '../shared/use-admin-query';

export function AdminUsers() {
  const session = useAdminSession();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState({ search: '', page: 0 });
  const [pendingId, setPendingId] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(
    (session: AccountRequest) => adminApi.users(session, filter.page, filter.search),
    [filter],
  );
  const users = useAdminQuery(load);

  const changePlan = (user: AdminUser) => {
    if (!session || pendingId || user.role !== 'USER') return;
    const next = user.planType === 'FREE' ? 'PREMIUM' : 'FREE';
    Alert.alert('Đổi gói tài khoản?', `${user.displayName} sẽ dùng gói ${next}.`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Đổi gói',
        onPress: async () => {
          setPendingId(user.id);
          setNotice('');
          setError('');
          try {
            const updated = await adminApi.updateUserPlan(session, user.id, next);
            users.setData((current) =>
              current
                ? {
                    ...current,
                    items: current.items.map((item) => (item.id === updated.id ? updated : item)),
                  }
                : current,
            );
            setNotice(`Đã đổi gói tài khoản #${updated.id} thành ${updated.planType}.`);
          } catch (reason) {
            setError(toApiError(reason).message);
          } finally {
            setPendingId('');
          }
        },
      },
    ]);
  };

  return (
    <AdminScreen title="Gói tài khoản">
      <Card style={adminStyles.panel}>
        <TextField
          label="Email hoặc tên hiển thị"
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
        />
        <Button
          title="Tìm tài khoản"
          onPress={() => setFilter({ page: 0, search: search.trim() })}
        />
      </Card>
      {notice ? (
        <Text accessibilityLiveRegion="polite" style={adminStyles.text}>
          {notice}
        </Text>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={adminStyles.error}>
          {error}
        </Text>
      ) : null}
      <QueryState isLoading={users.isLoading} error={users.error} onRetry={users.reload} />
      {users.data && !users.isLoading && !users.error ? (
        <>
          {users.data.items.length === 0 ? (
            <Text style={adminStyles.muted}>Không có tài khoản phù hợp.</Text>
          ) : null}
          {users.data.items.map((user) => (
            <Card key={user.id} style={adminStyles.panel}>
              <Text style={adminStyles.heading}>{user.displayName}</Text>
              {user.email ? <Text style={adminStyles.text}>{user.email}</Text> : null}
              <Text style={adminStyles.muted}>
                #{user.id} · {user.status} · {user.planType}
              </Text>
              {user.role === 'USER' ? (
                <Button
                  title={user.planType === 'FREE' ? 'Chuyển sang Premium' : 'Chuyển sang Free'}
                  onPress={() => changePlan(user)}
                  disabled={!!pendingId}
                  loading={pendingId === user.id}
                  variant="secondary"
                />
              ) : null}
            </Card>
          ))}
          <Pagination page={users.data} onChange={(page) => setFilter({ ...filter, page })} />
        </>
      ) : null}
    </AdminScreen>
  );
}
