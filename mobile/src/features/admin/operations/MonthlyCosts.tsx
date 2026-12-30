import { Feather } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius } from '@/theme';
import type { AiCost } from '@/types/admin';

import { adminStyles, QueryState } from '../shared/AdminScreen';
import {
  formatUsd,
  priceDate,
  priceRates,
  summarizeCost,
} from '../shared/ai-cost';

import { vietnamDay } from './admin-dates';

interface Props {
  month: string;
  model: string;
  onChange: (month: string) => void;
  query: {
    data?: AiCost[];
    error: string;
    isLoading: boolean;
    reload: () => void;
  };
}

export function MonthlyCosts({ month, model, onChange, query }: Props) {
  const [year, number] = month.split('-');
  const totals = query.data && summarizeCost(query.data);
  const change = (offset: number) => {
    const date = new Date(month + '-01T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth() + offset);
    onChange(date.toISOString().slice(0, 7));
  };
  const isCurrent = month >= vietnamDay().slice(0, 7);

  return (
    <View style={adminStyles.stack}>
      <View style={styles.row}>
        <Text
          style={styles.title}
          accessibilityRole="header"
        >
          Chi phí theo tháng
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tháng trước"
          hitSlop={8}
          onPress={() => change(-1)}
        >
          <Feather
            name="chevron-left"
            size={19}
            color={colors.primary}
          />
        </Pressable>
        <Text style={styles.label}>
          {number}/{year}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tháng sau"
          disabled={isCurrent}
          hitSlop={8}
          onPress={() => change(1)}
        >
          <Feather
            name="chevron-right"
            size={19}
            color={isCurrent ? colors.placeholder : colors.primary}
          />
        </Pressable>
      </View>
      <QueryState
        error={query.error}
        isLoading={query.isLoading}
        onRetry={query.reload}
      />
      {totals && query.data ? (
        <View style={[adminStyles.panel, styles.surface]}>
          <View style={styles.row}>
            <Text style={styles.label}>{model || 'Tất cả mô hình'}</Text>
            <Text style={styles.amount}>{totals.total}</Text>
          </View>
          <Text style={adminStyles.muted}>
            {totals.detail} · Giờ Việt Nam
          </Text>
          {query.data.length === 0 ? (
            <Text style={adminStyles.muted}>Chưa có dữ liệu tháng này.</Text>
          ) : null}
          {query.data.map((row) => (
            <View
              key={JSON.stringify([row.model, row.price?.id])}
              style={styles.entry}
            >
              <View style={styles.row}>
                <Text style={styles.label}>{row.model}</Text>
                <Text style={styles.amount}>
                  {row.unpricedRequests && !row.totalCostUsd
                    ? 'Chưa có giá'
                    : formatUsd(row.totalCostUsd)}
                </Text>
              </View>
              {row.price ? (
                <>
                  <Text style={adminStyles.muted}>
                    Giá #{row.price.id} · {priceDate(row.price)}
                  </Text>
                  <Text style={adminStyles.muted}>
                    {priceRates(row.price)} / triệu token
                  </Text>
                </>
              ) : null}
              <Text style={adminStyles.muted}>
                {row.requests} yêu cầu
                {row.unpricedRequests
                  ? ' · ' + row.unpricedRequests + ' chưa có giá'
                  : ''}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  surface: { backgroundColor: colors.surface, borderRadius: radius.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: {
    flex: 1,
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  label: {
    flexShrink: 1,
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 14,
  },
  amount: {
    marginLeft: 'auto',
    color: colors.primary,
    fontFamily: fonts.semiBold,
    fontSize: 14,
  },
  entry: {
    borderTopColor: colors.divider,
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 5,
  },
});
