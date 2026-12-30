import { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';

import { Card } from '@/components/ui/Card';
import { SearchBar } from '@/components/ui/SearchBar';
import { adminApi } from '@/services/api/admin.api';
import { colors, fonts, fontSize } from '@/theme';
import type { AccountRequest } from '@/types/account';
import type { AdminUser } from '@/types/admin';
import { toApiError } from '@/utils/api-error';

import { AdminNotice } from '../shared/AdminNotice';
import { AdminScreen, Pagination, QueryState } from '../shared/AdminScreen';
import { useAdminQuery, useAdminSession } from '../shared/use-admin-query';

import { AdminUserRow } from './AdminUserRow';

export function AdminUsers() {
  const session = useAdminSession();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState({ search: '', page: 0 });
  const [pendingId, setPendingId] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(
    (session: AccountRequest) =>
      adminApi.users(session, filter.page, filter.search),
    [filter],
  );
  const users = useAdminQuery(load);
  const page = !users.isLoading && !users.error ? users.data : undefined;
  const submitSearch = () => setFilter({ page: 0, search: search.trim() });

  const changePlan = (user: AdminUser) => {
    if (
      !session ||
      pendingId ||
      user.role !== 'USER' ||
      user.status === 'DELETED'
    ) {
      return;
    }
    const next = user.planType === 'FREE' ? 'PREMIUM' : 'FREE';
    Alert.alert(
      'Đổi gói tài khoản?',
      `${user.displayName} sẽ dùng gói ${next}.`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Đổi gói',
          onPress: async () => {
            setPendingId(user.id);
            setNotice('');
            setError('');
            try {
              const updated = await adminApi.updateUserPlan(
                session,
                user.id,
                next,
              );
              users.setData((current) => {
                if (!current) return current;

                const items = current.items.map((item) =>
                  item.id === updated.id ? updated : item,
                );
                return { ...current, items };
              });
              const { id, planType } = updated;
              setNotice(`Đã đổi gói tài khoản #${id} thành ${planType}.`);
            } catch (reason) {
              const error = toApiError(reason);
              setError(error.message);
              if (error.code === 'USER_DELETED') users.reload();
            } finally {
              setPendingId('');
            }
          },
        },
      ],
    );
  };

  return (
    <AdminScreen
      title="Người dùng"
      subtitle={
        page ? `${page.total.toLocaleString('vi-VN')} tài khoản` : undefined
      }
    >
      <SearchBar
        label="Email hoặc tên hiển thị"
        actionLabel="Tìm tài khoản"
        value={search}
        onChangeText={setSearch}
        onSearch={submitSearch}
      />
      {notice ? (
        <AdminNotice
          message={notice}
          tone="success"
        />
      ) : null}
      {error ? (
        <AdminNotice
          message={error}
          tone="error"
        />
      ) : null}
      <QueryState
        isLoading={users.isLoading}
        error={users.error}
        onRetry={users.reload}
      />
      {page ? (
        <>
          <Card>
            {page.items.length === 0 ? (
              <Text style={styles.empty}>Không có tài khoản phù hợp.</Text>
            ) : null}
            {page.items.map((user, index) => (
              <AdminUserRow
                key={user.id}
                user={user}
                divided={index > 0}
                isUpdating={!!pendingId}
                isBusy={pendingId === user.id}
                onChangePlan={() => changePlan(user)}
              />
            ))}
          </Card>
          <Pagination
            page={page}
            onChange={(page) =>
              setFilter((current) => ({ ...current, page }))
            }
          />
        </>
      ) : null}
    </AdminScreen>
  );
}

const styles = StyleSheet.create({
  empty: {
    padding: 16,
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
  },
});
