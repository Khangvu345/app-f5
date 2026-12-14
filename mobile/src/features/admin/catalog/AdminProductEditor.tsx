import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { TextField } from '@/components/ui/TextField';
import { adminApi } from '@/services/api/admin.api';
import type { AccountRequest } from '@/types/account';
import type { Product } from '@/types/admin';
import { ApiError, toApiError } from '@/utils/api-error';

import { AdminScreen, adminStyles, QueryState } from '../shared/AdminScreen';
import { useAdminQuery, useAdminSession } from '../shared/use-admin-query';

import { PRODUCT_FIELDS, productDraft, productInput, productPatch } from './admin-product';

interface Props {
  product: Product | null;
  session: AccountRequest;
  onSaved: (product: Product) => void;
  onReload: (message: string) => void;
}

function ProductForm({ product, session, onSaved, onReload }: Props) {
  const [draft, setDraft] = useState(() => productDraft(product));
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const isEditable = product?.active !== false && !isSaving;

  const mutate = async (action: () => Promise<void>) => {
    setIsSaving(true);
    setError('');
    try {
      await action();
    } catch (reason) {
      const failure = toApiError(reason);
      if (failure.status === 409 && failure.code === 'VERSION_CONFLICT') {
        onReload('Sản phẩm vừa thay đổi. Kiểm tra phiên bản mới trước khi lưu lại.');
      } else {
        setError(failure.message);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const save = async () => {
    const payload = productInput(draft, product);
    if (typeof payload === 'string') return setError(payload);
    if (!product) {
      await mutate(async () => onSaved(await adminApi.createProduct(session, payload)));
      return;
    }
    const patch = productPatch(product, payload);
    if (!patch) return setError('Hãy thay đổi ít nhất một trường trước khi lưu.');
    await mutate(async () =>
      onSaved(await adminApi.updateProduct(session, product.productId, patch)),
    );
  };

  const stop = () => {
    if (!product) return;
    Alert.alert('Ngừng bán sản phẩm?', product.title, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Ngừng bán',
        style: 'destructive',
        onPress: () => {
          void mutate(async () => {
            await adminApi.stopProduct(session, product.productId, product.version);
            onReload('Đã ngừng bán sản phẩm.');
          });
        },
      },
    ]);
  };

  return (
    <Card style={adminStyles.panel}>
      {product ? (
        <Text style={adminStyles.muted}>
          #{product.productId} · Phiên bản {product.version} · Danh mục {product.catalogVersion} ·{' '}
          {product.active ? 'Đang bán' : 'Đã ngừng bán'}
        </Text>
      ) : null}
      {PRODUCT_FIELDS.map(({ key, label }) => (
        <TextField
          key={key}
          label={label}
          value={draft[key]}
          editable={isEditable}
          keyboardType={key === 'priceVnd' ? 'number-pad' : 'default'}
          multiline={key === 'description'}
          autoCapitalize={key.endsWith('Url') ? 'none' : 'sentences'}
          maxLength={key === 'title' ? 200 : undefined}
          onChangeText={(value) => setDraft((current) => ({ ...current, [key]: value }))}
        />
      ))}
      {error ? (
        <Text accessibilityRole="alert" style={adminStyles.error}>
          {error}
        </Text>
      ) : null}
      {product?.active !== false ? (
        <View style={adminStyles.stack}>
          <Button
            title={product ? 'Lưu thay đổi' : 'Thêm sản phẩm'}
            onPress={() => void save()}
            loading={isSaving}
          />
          {product ? (
            <Button
              title="Ngừng bán sản phẩm"
              variant="danger"
              disabled={isSaving}
              onPress={stop}
            />
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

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
      router.replace({ pathname: '/admin/products/[id]', params: { id: item.productId } });
    } else {
      query.setData(item);
    }
  };

  return (
    <AdminScreen title={id === 'new' ? 'Thêm sản phẩm' : 'Thông tin sản phẩm'}>
      {notice ? (
        <Text accessibilityLiveRegion="polite" style={adminStyles.text}>
          {notice}
        </Text>
      ) : null}
      <QueryState isLoading={query.isLoading} error={query.error} onRetry={query.reload} />
      {session && query.data !== undefined && !query.isLoading && !query.error ? (
        <ProductForm
          key={query.data ? `${query.data.productId}/${query.data.version}` : 'new'}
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
