import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { TextField } from '@/components/ui/TextField';
import { adminApi } from '@/services/api/admin.api';
import { colors, fonts, fontSize } from '@/theme';
import type { AccountRequest } from '@/types/account';
import type { Product } from '@/types/admin';
import { toApiError } from '@/utils/api-error';

import { AdminNotice } from '../shared/AdminNotice';

import {
  PRODUCT_FIELDS,
  productDraft,
  productInput,
  productPatch,
} from './admin-product';
import { AdminProductThumbnail } from './AdminProductThumbnail';

const PURCHASE_FIELDS = new Set(['purchaseUrl', 'storeAddress', 'imageUrl']);
const FIELD_GROUPS = [
  {
    title: 'Thông tin cơ bản',
    fields: PRODUCT_FIELDS.filter(({ key }) => !PURCHASE_FIELDS.has(key)),
  },
  {
    title: 'Cửa hàng và hình ảnh',
    fields: PRODUCT_FIELDS.filter(({ key }) => PURCHASE_FIELDS.has(key)),
  },
];

function keyboardFor(field: string) {
  if (field === 'priceVnd') return 'number-pad';
  if (field.endsWith('Url')) return 'url';
  return 'default';
}

interface Props {
  product: Product | null;
  session: AccountRequest;
  onSaved: (product: Product) => void;
  onReload: (message: string) => void;
}

export function AdminProductForm({
  product,
  session,
  onSaved,
  onReload,
}: Props) {
  const [draft, setDraft] = useState(() => productDraft(product));
  const [error, setError] = useState('');
  const [pendingAction, setPendingAction] = useState<'save' | 'stop' | null>(
    null,
  );
  const isEditable = product?.active !== false && pendingAction === null;

  const mutate = async (
    kind: 'save' | 'stop',
    action: () => Promise<void>,
  ) => {
    setPendingAction(kind);
    setError('');
    try {
      await action();
    } catch (reason) {
      const failure = toApiError(reason);
      if (failure.status === 409 && failure.code === 'VERSION_CONFLICT') {
        // Tải lại phiên bản hiện hành trước khi cho phép lưu tiếp.
        onReload(
          'Sản phẩm vừa thay đổi. Kiểm tra phiên bản mới trước khi lưu lại.',
        );
      } else {
        setError(failure.message);
      }
    } finally {
      setPendingAction(null);
    }
  };

  const save = async () => {
    const payload = productInput(draft, product);
    if (typeof payload === 'string') return setError(payload);
    if (!product) {
      await mutate('save', async () =>
        onSaved(await adminApi.createProduct(session, payload)),
      );
      return;
    }
    const patch = productPatch(product, payload);
    if (!patch) {
      return setError('Hãy thay đổi ít nhất một trường trước khi lưu.');
    }
    await mutate('save', async () =>
      onSaved(
        await adminApi.updateProduct(session, product.productId, patch),
      ),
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
          void mutate('stop', async () => {
            await adminApi.stopProduct(
              session,
              product.productId,
              product.version,
            );
            onReload('Đã ngừng bán sản phẩm.');
          });
        },
      },
    ]);
  };

  return (
    <>
      {product ? (
        <Card style={styles.summary}>
          <AdminProductThumbnail
            imageUrl={product.imageUrl}
            size={52}
          />
          <View style={styles.summaryDetails}>
            <View style={styles.status}>
              <Badge
                label={product.active ? 'Đang bán' : 'Đã ngừng bán'}
                tone={product.active ? 'primary' : 'neutral'}
              />
            </View>
            <Text
              accessibilityRole="header"
              style={styles.productTitle}
            >
              {product.title}
            </Text>
            <Text style={styles.metadata}>
              #{product.productId} · {product.category || 'Chưa phân loại'} ·
              Phiên bản {product.version}
            </Text>
          </View>
        </Card>
      ) : null}
      {FIELD_GROUPS.map(({ title, fields }) => (
        <View
          key={title}
          style={styles.section}
        >
          <Text
            accessibilityRole="header"
            style={styles.sectionTitle}
          >
            {title}
          </Text>
          <Card style={styles.fields}>
            {fields.map(({ key, label }) => (
              <TextField
                key={key}
                label={label}
                value={draft[key]}
                isRequired={key === 'title' || key === 'priceVnd'}
                editable={isEditable}
                keyboardType={keyboardFor(key)}
                multiline={key === 'description'}
                autoCapitalize={key.endsWith('Url') ? 'none' : 'sentences'}
                maxLength={key === 'title' ? 200 : undefined}
                style={[
                  styles.input,
                  key === 'description' && styles.multiline,
                ]}
                onChangeText={(value) =>
                  setDraft((current) => ({ ...current, [key]: value }))
                }
              />
            ))}
          </Card>
        </View>
      ))}
      {error ? (
        <AdminNotice
          message={error}
          tone="error"
        />
      ) : null}
      {product?.active !== false ? (
        <View style={styles.actions}>
          <Button
            title={product ? 'Lưu thay đổi' : 'Thêm sản phẩm'}
            onPress={() => void save()}
            loading={pendingAction === 'save'}
            disabled={pendingAction === 'stop'}
          />
          {product ? (
            <Button
              title="Ngừng bán sản phẩm"
              variant="danger"
              disabled={pendingAction === 'save'}
              loading={pendingAction === 'stop'}
              onPress={stop}
            />
          ) : null}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  summary: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
  },
  summaryDetails: {
    flex: 1,
    gap: 5,
  },
  status: { alignSelf: 'flex-start' },
  productTitle: {
    fontFamily: fonts.bold,
    fontSize: fontSize.lg,
    color: colors.text,
  },
  metadata: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
  section: { gap: 8 },
  sectionTitle: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    color: colors.text,
  },
  fields: {
    gap: 12,
    padding: 14,
  },
  input: {
    minHeight: 44,
    fontSize: fontSize.base,
  },
  multiline: { minHeight: 76 },
  actions: { gap: 8 },
});
