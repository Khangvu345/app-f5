import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SelectField } from '@/components/ui/SelectField';
import { TextField } from '@/components/ui/TextField';
import { formatVnd } from '@/features/gifts/utils/formatVnd';
import { adminApi } from '@/services/api/admin.api';
import type { AccountRequest } from '@/types/account';

import { AdminScreen, adminStyles, Pagination, QueryState } from '../shared/AdminScreen';
import { useAdminQuery } from '../shared/use-admin-query';

const PRODUCT_STATES = [
  { value: 'active', label: 'Đang bán' },
  { value: 'stopped', label: 'Đã ngừng bán' },
] as const;

export function AdminCatalog() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState({ search: '', page: 0, active: 'active' });
  const load = useCallback(
    (session: AccountRequest) =>
      adminApi.products(session, filter.page, filter.search, filter.active === 'active'),
    [filter],
  );
  const products = useAdminQuery(load);

  return (
    <AdminScreen title="Danh mục sản phẩm">
      <Button
        title="Thêm sản phẩm"
        onPress={() => router.push({ pathname: '/admin/products/[id]', params: { id: 'new' } })}
      />
      <Card style={adminStyles.panel}>
        <TextField label="Tìm theo tên sản phẩm" value={search} onChangeText={setSearch} />
        <SelectField
          label="Trạng thái"
          options={PRODUCT_STATES}
          value={filter.active === 'active' ? 'active' : 'stopped'}
          onChange={(active) => setFilter({ ...filter, page: 0, active })}
        />
        <Button
          title="Tìm sản phẩm"
          variant="secondary"
          onPress={() => setFilter({ ...filter, page: 0, search: search.trim() })}
        />
      </Card>
      <QueryState isLoading={products.isLoading} error={products.error} onRetry={products.reload} />
      {products.data && !products.isLoading && !products.error ? (
        <>
          {products.data.items.length === 0 ? (
            <Text style={adminStyles.muted}>Không có sản phẩm phù hợp.</Text>
          ) : null}
          {products.data.items.map((item) => (
            <Card key={item.productId} style={adminStyles.panel}>
              <Text style={adminStyles.heading}>{item.title}</Text>
              <Text style={adminStyles.text}>{formatVnd(item.priceVnd)}</Text>
              <Text style={adminStyles.muted}>
                #{item.productId} · Phiên bản {item.version}
              </Text>
              <Button
                title={`Xem sản phẩm #${item.productId}`}
                variant="secondary"
                onPress={() =>
                  router.push({ pathname: '/admin/products/[id]', params: { id: item.productId } })
                }
              />
            </Card>
          ))}
          <Pagination page={products.data} onChange={(page) => setFilter({ ...filter, page })} />
        </>
      ) : null}
    </AdminScreen>
  );
}
