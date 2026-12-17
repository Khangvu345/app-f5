import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { adminApi } from '@/services/api/admin.api';
import type { AccountRequest } from '@/types/account';
import type { Product } from '@/types/admin';
import { ApiError } from '@/utils/api-error';

import { AdminNotice } from '../shared/AdminNotice';
import { AdminScreen, QueryState } from '../shared/AdminScreen';
import { useAdminQuery, useAdminSession } from '../shared/use-admin-query';

import { AdminProductForm } from './AdminProductForm';

export function AdminProductEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useAdminSession();
  const [notice, setNotice] = useState('');
  const load = useCallback(
    async (session: AccountRequest) => {
      if (id === 'new') return null;
      if (!/^\d+$/.test(id)) throw new ApiError('Mã sản phẩm không hợp lệ.');
      return adminApi.product(session, id);
    },
    [id],
  );
  const query = useAdminQuery(load);

  const onSaved = (item: Product) => {
    setNotice('Đã lưu sản phẩm.');
    if (id === 'new') {
      router.replace({
        pathname: '/admin/products/[id]',
        params: { id: item.productId },
      });
    } else {
      query.setData(item);
    }
  };

  return (
    <AdminScreen
      title={id === 'new' ? 'Thêm sản phẩm' : 'Chi tiết sản phẩm'}
      detail
    >
      {notice ? <AdminNotice message={notice} /> : null}
      <QueryState
        isLoading={query.isLoading}
        error={query.error}
        onRetry={query.reload}
      />
      {session &&
      query.data !== undefined &&
      !query.isLoading &&
      !query.error ? (
        <AdminProductForm
          key={
            query.data
              ? `${query.data.productId}/${query.data.version}`
              : 'new'
          }
          product={query.data}
          session={session}
          onSaved={onSaved}
          onReload={(message) => {
            setNotice(message);
            query.reload();
          }}
        />
      ) : null}
    </AdminScreen>
  );
}
