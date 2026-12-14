import { setStringAsync } from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { adminApi } from '@/services/api/admin.api';
import type { AccountRequest } from '@/types/account';

import { AdminScreen, adminStyles, QueryState } from '../shared/AdminScreen';
import { useAdminQuery } from '../shared/use-admin-query';

export function AdminLogDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [notice, setNotice] = useState('');
  const load = useCallback((session: AccountRequest) => adminApi.log(session, id), [id]);
  const query = useAdminQuery(load);
  const log = query.data;
  const copyId = async (requestId: string) => {
    try {
      const isCopied = await setStringAsync(requestId);
      setNotice(isCopied ? 'Đã sao chép mã yêu cầu.' : 'Không thể sao chép mã yêu cầu.');
    } catch {
      setNotice('Không thể sao chép mã yêu cầu.');
    }
  };

  return (
    <AdminScreen title={`Nhật ký #${id}`}>
      <QueryState isLoading={query.isLoading} error={query.error} onRetry={query.reload} />
      {log && !query.isLoading && !query.error ? (
        <Card style={adminStyles.panel}>
          <Text style={adminStyles.heading}>
            {log.operation} · {log.outcome}
          </Text>
          {[
            ['Tạo lúc', log.createdAt],
            ['Hoàn tất lúc', log.completedAt],
            ['Mã yêu cầu', log.requestId],
            ['Mã sản phẩm', log.productId],
            ['Trạng thái AI', log.status],
            ['Mã lỗi', log.errorCode],
            ['Model', log.model],
            [
              'Dùng dự phòng',
              log.fallbackUsed === undefined ? undefined : log.fallbackUsed ? 'Có' : 'Không',
            ],
            ['Token vào', log.tokenInput],
            ['Token ra', log.tokenOutput],
            ['Chi phí (cent)', log.costCents],
            ['Gói', log.planType],
            ['Lượt/ngày', log.requestsPerDay],
            ['Món/lượt', log.suggestionsPerRequest],
            ['Phiên bản danh mục', log.catalogVersion],
            ['Bản dựng', log.buildSha],
          ]
            .filter(([, value]) => value !== undefined && value !== null)
            .map(([label, value]) => (
              <Text key={label} style={adminStyles.text} selectable>
                {label} · {value}
              </Text>
            ))}
          {log.requestId ? (
            <Button
              title="Sao chép mã yêu cầu"
              variant="secondary"
              onPress={() => {
                if (log.requestId) void copyId(log.requestId);
              }}
            />
          ) : null}
          {notice ? (
            <Text accessibilityLiveRegion="polite" style={adminStyles.muted}>
              {notice}
            </Text>
          ) : null}
        </Card>
      ) : null}
    </AdminScreen>
  );
}
