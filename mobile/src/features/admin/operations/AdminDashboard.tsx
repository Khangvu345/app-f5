import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { adminApi } from '@/services/api/admin.api';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, radius } from '@/theme';
import type { AccountRequest } from '@/types/account';
import type { AiStats, AiStatus } from '@/types/admin';
import { toApiError } from '@/utils/api-error';

import { AdminScreen, adminStyles } from '../shared/AdminScreen';
import { formatUsd } from '../shared/ai-cost';
import { useAdminQuery } from '../shared/use-admin-query';

import { validatePeriod, vietnamDay } from './admin-dates';
import { DashboardOverview } from './DashboardOverview';
import { DashboardRecentLogs } from './DashboardRecentLogs';
import { MonthlyCosts } from './MonthlyCosts';

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  weekday: 'long',
  day: '2-digit',
  month: '2-digit',
});

function describeRequests(row: AiStats) {
  return [
    `Đã tính ${row.requests}`,
    `Chờ ${row.queuedRequests}`,
    `Hoàn tất ${row.generatedRequests}`,
    `Một phần ${row.partialRequests}`,
    `Rỗng ${row.emptyRequests}`,
    `Lỗi ${row.failedRequests}`,
  ].join(' · ');
}

export function AdminDashboard() {
  const [filter, setFilter] = useState(() => {
    const today = vietnamDay();
    return { from: today.slice(0, 7) + '-01', to: today, model: '' };
  });
  const [applied, setApplied] = useState(filter);
  const [isFilterOpen, setFilterOpen] = useState(false);
  const [validation, setValidation] = useState('');
  const load = useCallback(
    async (session: AccountRequest) => {
      const rows = await adminApi.stats(session, {
        from: applied.from || undefined,
        to: applied.to || undefined,
        model: applied.model.trim() || undefined,
      });
      return { rows, updatedAt: Date.now() };
    },
    [applied],
  );
  const loadRecent = useCallback(
    (session: AccountRequest) => adminApi.logs(session, 0, {}),
    [],
  );
  const [month, setMonth] = useState(() => vietnamDay().slice(0, 7));
  const model = applied.model.trim();
  const loadCosts = useCallback(
    (session: AccountRequest) =>
      adminApi.costs(session, month, model || undefined),
    [month, model],
  );
  const costs = useAdminQuery(loadCosts);
  const stats = useAdminQuery(load);
  const recent = useAdminQuery(loadRecent);
  const logout = useAuthStore((state) => state.logout);

  const apply = () => {
    const error = validatePeriod(filter.from, filter.to);
    setValidation(error);
    if (!error) {
      setApplied({ ...filter });
      setFilterOpen(false);
    }
  };

  const openLogs = (
    from: string,
    to: string,
    model: string,
    status?: AiStatus,
  ) => {
    router.push({
      pathname: '/admin/logs',
      params: { from, to, model, ...(status && { status }) },
    });
  };

  const rows = stats.data?.rows;
  return (
    <AdminScreen
      title="Vận hành"
      subtitle={`Quản trị · ${dateFormat.format(new Date())}`}
      action={
        <Badge
          label="ADMIN"
          tone="primary"
        />
      }
      isHome
      onRefresh={() => {
        stats.reload();
        recent.reload();
        costs.reload();
      }}
      refreshing={
        stats.isRefreshing || recent.isRefreshing || costs.isRefreshing
      }
    >
      <DashboardOverview
        data={stats.data}
        isLoading={stats.isLoading}
        error={stats.error}
        onRetry={stats.reload}
        onOpenLogs={(status) =>
          openLogs(applied.from, applied.to, applied.model.trim(), status)
        }
      />
      <DashboardRecentLogs
        data={recent.data}
        isLoading={recent.isLoading}
        error={recent.error}
        onRetry={recent.reload}
      />
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text
            accessibilityRole="header"
            style={styles.sectionTitle}
          >
            Thống kê theo mô hình
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: isFilterOpen }}
            hitSlop={8}
            onPress={() => setFilterOpen((open) => !open)}
            style={styles.filterLink}
          >
            <Feather
              name="sliders"
              size={14}
              color={colors.primary}
            />
            <Text style={styles.link}>
              {isFilterOpen ? 'Ẩn bộ lọc' : 'Bộ lọc'}
            </Text>
          </Pressable>
        </View>
        <Text style={styles.muted}>
          {applied.from || 'Từ đầu'} → {applied.to || 'Hiện tại'}
          {applied.model.trim() ? ` · ${applied.model.trim()}` : ''}
        </Text>
        {isFilterOpen ? (
          <View style={[styles.surface, styles.filterPanel]}>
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
              autoCapitalize="none"
            />
            {validation ? (
              <Text
                accessibilityRole="alert"
                style={adminStyles.error}
              >
                {validation}
              </Text>
            ) : null}
            <Button
              title="Xem thống kê"
              onPress={apply}
            />
          </View>
        ) : null}
        {!stats.isLoading && !stats.error && rows ? (
          <View style={[styles.surface, styles.list]}>
            {rows.length === 0 ? (
              <Text style={styles.empty}>
                Chưa có hoạt động AI trong kỳ thống kê.
              </Text>
            ) : (
              rows.map((row, index) => (
                <Pressable
                  key={JSON.stringify([row.statDate, row.model])}
                  accessibilityRole="button"
                  accessibilityHint="Mở nhật ký của ngày và model này"
                  onPress={() =>
                    openLogs(row.statDate, row.statDate, row.model)
                  }
                  style={({ pressed }) => [
                    styles.logRow,
                    index > 0 && styles.divided,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.rowBody}>
                    <Text style={styles.rowTitle}>
                      {row.model} · {row.statDate}
                    </Text>
                    <Text style={styles.muted}>{describeRequests(row)}</Text>
                    <Text style={styles.muted}>
                      Token vào {row.totalTokensIn} · Token ra{' '}
                      {row.totalTokensOut} · {formatUsd(row.totalCostUsd)}
                      {row.unpricedRequests
                        ? ` · ${row.unpricedRequests} chưa có giá`
                        : ''}
                    </Text>
                  </View>
                  <Feather
                    name="chevron-right"
                    color={colors.textMuted}
                    size={17}
                  />
                </Pressable>
              ))
            )}
          </View>
        ) : null}
      </View>

      <MonthlyCosts
        month={month}
        model={model}
        onChange={setMonth}
        query={costs}
      />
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

const styles = StyleSheet.create({
  surface: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
  },
  muted: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
  },
  section: { gap: 10 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 20,
  },
  sectionTitle: {
    flexShrink: 1,
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  link: {
    color: colors.primary,
    fontFamily: fonts.semiBold,
    fontSize: 12,
  },
  filterLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  list: { overflow: 'hidden' },
  logRow: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  divided: {
    borderTopColor: colors.divider,
    borderTopWidth: 1,
  },
  rowBody: {
    flex: 1,
    gap: 4,
  },
  rowTitle: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 19,
  },
  empty: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 13,
    padding: 16,
  },
  filterPanel: {
    padding: 16,
    gap: 12,
  },
  pressed: { opacity: 0.65 },
});
