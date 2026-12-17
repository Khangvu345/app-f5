import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { IconButton } from '@/components/ui/IconButton';
import { SearchBar } from '@/components/ui/SearchBar';
import { adminApi } from '@/services/api/admin.api';
import { colors, fonts, fontSize } from '@/theme';
import type { AccountRequest } from '@/types/account';

import { AdminScreen, Pagination, QueryState } from '../shared/AdminScreen';
import { useAdminQuery } from '../shared/use-admin-query';

import { AdminCatalogRow } from './AdminCatalogRow';
import { CategoryPicker } from './CategoryPicker';

const PRODUCT_STATES = [
  { value: 'active', label: 'Đang bán' },
  { value: 'stopped', label: 'Đã ngừng bán' },
] as const;

interface CatalogFilter {
  search: string;
  page: number;
  active: string;
  category?: string;
}

export function AdminCatalog() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<CatalogFilter>({
    search: '',
    page: 0,
    active: 'active',
  });
  const load = useCallback(
    (session: AccountRequest) =>
      adminApi.products(
        session,
        filter.page,
        filter.search,
        filter.active === 'active',
        filter.category,
      ),
    [filter],
  );
  const products = useAdminQuery(load);
  const page =
    !products.isLoading && !products.error ? products.data : undefined;
  function changeStatus(active: string) {
    if (active === filter.active) return;
    setFilter({
      active,
      search: filter.search,
      page: 0,
    });
  }

  const submitSearch = () =>
    setFilter((current) => ({ ...current, page: 0, search: search.trim() }));

  return (
    <AdminScreen
      title="Sản phẩm"
      subtitle={
        page ? `${page.total.toLocaleString('vi-VN')} sản phẩm` : undefined
      }
      action={
        <IconButton
          icon="add"
          label="Thêm sản phẩm"
          tone="filled"
          onPress={() =>
            router.push({
              pathname: '/admin/products/[id]',
              params: { id: 'new' },
            })
          }
        />
      }
    >
      <View style={styles.filters}>
        <SearchBar
          label="Tìm tên, mã hoặc danh mục"
          actionLabel="Tìm sản phẩm"
          value={search}
          onChangeText={setSearch}
          onSearch={submitSearch}
        />
        <View style={styles.chips}>
          {PRODUCT_STATES.map(({ value, label }) => {
            const isSelected = filter.active === value;
            return (
              <Chip
                key={value}
                label={label}
                isSelected={isSelected}
                onPress={() => changeStatus(value)}
              />
            );
          })}
        </View>

        <CategoryPicker
          categories={page?.categories ?? []}
          value={filter.category}
          onSelect={(category) => setFilter({ ...filter, category, page: 0 })}
        />
      </View>

      <QueryState
        isLoading={products.isLoading}
        error={products.error}
        onRetry={products.reload}
      />
      {page ? (
        <>
          <Card>
            {page.items.length === 0 ? (
              <Text style={styles.empty}>Không có sản phẩm phù hợp.</Text>
            ) : null}
            {page.items.map((item, index) => (
              <AdminCatalogRow
                key={item.productId}
                item={item}
                divided={index > 0}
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
  filters: { gap: 12 },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  empty: {
    padding: 16,
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
  },
});
