import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ErrorState } from '@/components/ui/ErrorState';
import { Header } from '@/components/ui/Header';
import { Loading } from '@/components/ui/Loading';
import { Screen } from '@/components/ui/Screen';
import { BudgetOverview } from '@/features/budget/components/BudgetOverview';
import { openOccurrence } from '@/features/events/components/OccurrenceRow';
import { formatDaysUntil, todayVn } from '@/features/events/utils/dates';
import { formatMoney } from '@/features/events/utils/format';
import { RELATIONSHIP_LABELS } from '@/features/recipients/types/recipients.types';
import { getOccurrenceStatistics, getStatistics } from '@/features/statistics/api/statistics.api';
import type { StatisticsData } from '@/features/statistics/types/statistics.types';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';
import type { BudgetSummary } from '@/types/budget';

function SummaryCard({ data }: { data: StatisticsData }) {
  const spent = formatMoney(0, data.actualSpendX100);
  const hasBudget = data.budgetAmountX100 !== null;
  const budget = hasBudget ? formatMoney(0, data.budgetAmountX100) : 'Chưa đặt';
  const spentValue = BigInt(data.actualSpendX100);
  const budgetValue = data.budgetAmountX100 !== null ? BigInt(data.budgetAmountX100) : 0n;
  const percent = data.percent;
  const percentLabel =
    percent === null ? '—' : `${percent.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
  const actualWidth = Math.min(Math.max(percent ?? 0, 0), 100);
  const forecastValue = BigInt(data.forecastSpendX100);
  const forecast = data.forecastSpendX100;
  const remaining =
    budgetValue > spentValue + forecastValue
      ? (budgetValue - spentValue - forecastValue).toString()
      : '0';
  const forecastPercent =
    budgetValue > 0n
      ? Math.min(Math.max(100 - actualWidth, 0), Number((forecastValue * 100n) / budgetValue))
      : 0;

  return (
    <View style={styles.card}>
      <View style={styles.summaryTop}>
        <Text style={styles.muted}>Đã chi thực tế</Text>
        <Text style={styles.muted}>/ {budget}</Text>
      </View>
      <Text style={styles.total}>{spent}</Text>
      <View style={styles.track}>
        <View style={[styles.actualFill, { width: `${actualWidth}%` }]} />
        <View style={[styles.forecastFill, { width: `${forecastPercent}%` }]} />
      </View>
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={styles.legendDot} />
          <Text style={styles.muted}>Thực tế {percentLabel}</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, styles.forecastDot]} />
          <Text style={styles.muted}>Dự kiến {formatMoney(0, forecast)}</Text>
        </View>
      </View>
      <View style={styles.legendItem}>
        <View style={[styles.legendDot, styles.remainingDot]} />
        <Text style={styles.muted}>Còn {formatMoney(0, remaining)}</Text>
      </View>
    </View>
  );
}

function MonthlyChart({ data }: { data: StatisticsData['monthly'] }) {
  const maximum = data.reduce((max, item) => {
    const amount = BigInt(item.amountX100);
    return amount > max ? amount : max;
  }, 0n);

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Chi theo tháng</Text>
      <View style={styles.chart}>
        {data.map((item) => {
          const amount = BigInt(item.amountX100);
          const height = maximum > 0n ? Math.max(3, Number((amount * 100n) / maximum)) : 3;
          return (
            <View key={item.month} style={styles.chartColumn}>
              <View style={styles.barArea}>
                <View style={[styles.bar, { height: `${height}%` }]} />
              </View>
              <Text style={styles.monthLabel}>{item.month}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function RelationshipSection({ data }: { data: StatisticsData['relationships'] }) {
  const maximum = data.reduce((max, item) => {
    const amount = BigInt(item.amountX100);
    return amount > max ? amount : max;
  }, 0n);

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Theo nhóm quan hệ</Text>
      {data.length === 0 ? (
        <Text style={styles.muted}>Chưa có khoản chi gắn với người nhận trong năm nay.</Text>
      ) : (
        data.map((item, index) => {
          const amount = BigInt(item.amountX100);
          const width = maximum > 0n ? Number((amount * 100n) / maximum) : 0;
          const label = item.relationship
            ? RELATIONSHIP_LABELS[item.relationship]
            : 'Chưa phân loại';
          return (
            <View key={`${item.relationship ?? 'none'}-${index}`} style={styles.relationshipItem}>
              <View style={styles.relationshipTop}>
                <Text style={styles.bodyText}>{label}</Text>
                <Text style={styles.amountText}>{formatMoney(0, item.amountX100)}</Text>
              </View>
              <View style={styles.track}>
                <View style={[styles.actualFill, { width: `${width}%` }]} />
              </View>
            </View>
          );
        })
      )}
    </View>
  );
}

function UnpreparedSection({ data }: { data: StatisticsData['unpreparedEvents'] }) {
  return (
    <View style={styles.unpreparedSection}>
      <Text style={styles.cardTitle}>Sự kiện chưa chuẩn bị ({data.length})</Text>
      {data.length === 0 ? (
        <View style={styles.eventRow}>
          <Text style={styles.muted}>Bạn không có sự kiện nào cần chuẩn bị.</Text>
        </View>
      ) : (
        data.map((item) => {
          const days = Math.max(
            0,
            Math.ceil(
              (new Date(`${item.date}T12:00:00`).getTime() -
                new Date(`${todayVn()}T12:00:00`).getTime()) /
                86400000,
            ),
          );
          return (
            <Pressable key={item.id} style={styles.eventRow} onPress={() => openOccurrence(item)}>
              <View style={styles.eventText}>
                <Text numberOfLines={1} style={styles.bodyText}>
                  {item.title} · {item.date.slice(8, 10)}/{item.date.slice(5, 7)}
                </Text>
                {item.recipientNames.length > 0 ? (
                  <Text style={styles.muted}>{item.recipientNames.join(', ')}</Text>
                ) : null}
              </View>
              <View style={styles.daysBadge}>
                <Text style={styles.daysText}>{formatDaysUntil(days)}</Text>
              </View>
            </Pressable>
          );
        })
      )}
    </View>
  );
}

export function StatisticsScreen({ occurrenceId }: { occurrenceId?: string }) {
  const profile = useAuthStore((state) => state.profile);
  const status = useAuthStore((state) => state.status);
  const [data, setData] = useState<StatisticsData | BudgetSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const year = new Date().getFullYear();
  const title = occurrenceId === undefined ? `Thống kê ${year}` : 'Thống kê lần diễn ra';
  const requestRef = useRef(0);

  const load = useCallback(
    async (isActive: () => boolean = () => true) => {
      const requestedProfile = profile;

      if (!requestedProfile || status !== 'authenticated') return;

      const requestId = ++requestRef.current;

      const isCurrentRequest = () =>
        isActive() &&
        requestRef.current === requestId &&
        useAuthStore.getState().profile === requestedProfile &&
        useAuthStore.getState().status === 'authenticated';

      setIsLoading(true);
      setError(null);

      try {
        const result =
          occurrenceId === undefined
            ? await getStatistics(requestedProfile, year, todayVn())
            : await getOccurrenceStatistics(requestedProfile, occurrenceId);

        if (isCurrentRequest()) {
          setData(result);
        }
      } catch {
        if (isCurrentRequest()) {
          setError('Không thể tải thống kê. Vui lòng thử lại.');
        }
      } finally {
        if (isCurrentRequest()) {
          setIsLoading(false);
        }
      }
    },
    [occurrenceId, profile, status, year],
  );

  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      if (status === 'guest') {
        router.replace('/(auth)/login');
      } else if (status === 'authenticated' && profile) {
        void load(() => isActive);
      }

      return () => {
        isActive = false;
        requestRef.current += 1;
      };
    }, [load, profile, status]),
  );

  if (status !== 'authenticated' || !profile) {
    return (
      <Screen isFlush edges={['left', 'right']}>
        <Loading />
      </Screen>
    );
  }

  if (isLoading) {
    return (
      <Screen isFlush edges={['left', 'right']}>
        <Header variant="bar" title={title} />
        <Loading />
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen isFlush edges={['left', 'right']}>
        <Header variant="bar" title={title} />
        <ErrorState message={error} onRetry={() => void load()} />
      </Screen>
    );
  }

  if (!data) {
    return (
      <Screen isFlush edges={['left', 'right']}>
        <Header variant="bar" title={title} />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen isFlush edges={['left', 'right']}>
      <Header
        variant="bar"
        title={title}
        rightLabel="Sửa ngân sách"
        onRightPress={() =>
          occurrenceId === undefined
            ? router.push('/(app)/budget')
            : router.push({ pathname: '/(app)/budget', params: { occurrence: occurrenceId } })
        }
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {'year' in data ? (
          <>
            <SummaryCard data={data} />
            <MonthlyChart data={data.monthly} />
            <RelationshipSection data={data.relationships} />
            <UnpreparedSection data={data.unpreparedEvents} />
            <Text style={styles.footnote}>
              Chi tiêu thực tế bao gồm các khoản chi trong năm. Khoản chi không gắn với người nhận
              hoặc người nhận đã xóa được xếp vào nhóm Chưa phân loại. Giá ước tính của ý tưởng
              không tính vào chi thực tế.
            </Text>
          </>
        ) : (
          <BudgetOverview summary={data} />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.screen, paddingBottom: spacing.xl, gap: spacing.md },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: spacing.md,
    gap: spacing.sm,
  },
  summaryTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  total: { fontFamily: fonts.bold, fontSize: 30, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: fontSize.sm, color: colors.textMuted },
  cardTitle: { fontFamily: fonts.semiBold, fontSize: fontSize.lg, color: colors.text },
  track: {
    height: 9,
    flexDirection: 'row',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  actualFill: { height: '100%', backgroundColor: colors.primary },
  forecastFill: { height: '100%', backgroundColor: '#8CCBC2' },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 9, height: 9, borderRadius: 3, backgroundColor: colors.primary },
  forecastDot: { backgroundColor: '#8CCBC2' },
  remainingDot: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chart: {
    height: 155,
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 5,
    paddingTop: spacing.sm,
  },
  chartColumn: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  barArea: { flex: 1, width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  bar: {
    width: '58%',
    minHeight: 3,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
    backgroundColor: colors.primary,
  },
  monthLabel: { fontFamily: fonts.regular, fontSize: 10, color: colors.textMuted },
  relationshipItem: { gap: 5 },
  relationshipTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bodyText: { flex: 1, fontFamily: fonts.regular, fontSize: fontSize.md, color: colors.text },
  amountText: { fontFamily: fonts.semiBold, fontSize: fontSize.md, color: colors.text },
  unpreparedSection: { gap: spacing.sm },
  eventRow: {
    minHeight: 58,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  eventText: { flex: 1, gap: 3 },
  daysBadge: {
    backgroundColor: '#FCE8E5',
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  daysText: { fontFamily: fonts.semiBold, fontSize: fontSize.xs, color: colors.danger },
  footnote: { fontFamily: fonts.regular, fontSize: fontSize.xs, color: colors.textMuted },
});
