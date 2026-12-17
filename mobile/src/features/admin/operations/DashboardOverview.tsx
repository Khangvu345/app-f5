import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius } from '@/theme';
import type { AiStats, AiStatus } from '@/types/admin';

import { QueryState } from '../shared/AdminScreen';
import { summarizeCost } from '../shared/ai-cost';

const numberFormat = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 1,
});
const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

interface Props {
  data?: { rows: AiStats[]; updatedAt: number };
  isLoading: boolean;
  error: string;
  onRetry: () => void;
  onOpenLogs: (status?: AiStatus) => void;
}

function summarize(rows: AiStats[]) {
  const totals = {
    requests: 0,
    finished: 0,
    generated: 0,
    failed: 0,
    cost: summarizeCost(rows),
  };

  for (const row of rows) {
    // requests của API chỉ tính lượt trả đủ hoặc trả một phần gợi ý.
    const finished = row.requests + row.emptyRequests + row.failedRequests;
    totals.requests += finished + row.queuedRequests;
    totals.finished += finished;
    totals.generated += row.generatedRequests;
    totals.failed += row.failedRequests;
  }
  return totals;
}

function statusText(error: string, isLoading: boolean) {
  if (error) return 'Không thể tải thống kê';
  if (isLoading) return 'Đang tải thống kê AI';
  return 'Đã tải thống kê AI';
}

export function DashboardOverview({
  data,
  isLoading,
  error,
  onRetry,
  onOpenLogs,
}: Props) {
  const totals = data ? summarize(data.rows) : undefined;
  const metrics = totals
    ? [
        {
          label: 'Yêu cầu AI',
          value: numberFormat.format(totals.requests),
          detail: 'Tất cả trạng thái',
        },
        {
          label: 'Hoàn tất đầy đủ',
          value: numberFormat.format(totals.generated),
          detail: 'Yêu cầu trả đủ gợi ý',
          status: 'GENERATED' as const,
        },
        {
          label: 'Tỷ lệ lỗi AI',
          value: totals.finished
            ? `${numberFormat.format((totals.failed / totals.finished) * 100)}%`
            : '—',
          detail: `${numberFormat.format(totals.failed)} yêu cầu lỗi`,
          status: 'FAILED' as const,
        },
        {
          label: 'Chi phí AI',
          value: totals.cost.total,
          detail: totals.cost.detail,
        },
      ]
    : [];

  return (
    <>
      <View style={[styles.surface, styles.statusPanel]}>
        <Text style={styles.eyebrow}>TRẠNG THÁI DỮ LIỆU</Text>
        <View style={styles.statusLine}>
          <View
            style={[
              styles.dot,
              isLoading && styles.loadingDot,
              !!error && styles.errorDot,
            ]}
          />
          <Text style={styles.statusTitle}>
            {statusText(error, isLoading)}
          </Text>
        </View>
        {data && !isLoading && !error ? (
          <Text style={styles.muted}>
            Cập nhật {timeFormat.format(data.updatedAt)} · Giờ Việt Nam
          </Text>
        ) : null}
      </View>

      {error ? (
        <QueryState
          isLoading={false}
          error={error}
          onRetry={onRetry}
        />
      ) : null}
      {!isLoading && !error && totals ? (
        <View style={styles.metrics}>
          {[metrics.slice(0, 2), metrics.slice(2)].map((pair) => (
            <View
              key={pair[0].label}
              style={styles.metricRow}
            >
              {pair.map((metric) => (
                <Pressable
                  key={metric.label}
                  accessibilityRole="button"
                  accessibilityHint="Mở nhật ký của kỳ thống kê"
                  onPress={() => onOpenLogs(metric.status)}
                  style={({ pressed }) => [
                    styles.surface,
                    styles.metric,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.muted}>{metric.label}</Text>
                  <Text style={styles.metricValue}>{metric.value}</Text>
                  <Text
                    style={[
                      styles.metricDetail,
                      metric.status === 'FAILED' &&
                        totals.failed > 0 &&
                        styles.errorText,
                    ]}
                  >
                    {metric.detail}
                  </Text>
                </Pressable>
              ))}
            </View>
          ))}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  surface: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
  },
  statusPanel: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 5,
  },
  eyebrow: {
    color: colors.textMuted,
    fontFamily: fonts.semiBold,
    fontSize: 12,
  },
  statusLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusTitle: {
    flexShrink: 1,
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 17,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#2A9C5F',
  },
  loadingDot: { backgroundColor: colors.placeholder },
  errorDot: { backgroundColor: colors.danger },
  muted: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
  },
  metrics: { gap: 12 },
  metricRow: {
    flexDirection: 'row',
    gap: 12,
  },
  metric: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 3,
  },
  metricValue: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 23,
    lineHeight: 29,
  },
  metricDetail: {
    color: colors.textMuted,
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 15,
  },
  errorText: { color: colors.danger },
  pressed: { opacity: 0.65 },
});
