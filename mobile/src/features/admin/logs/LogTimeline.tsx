import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, fontSize, radius, spacing } from '@/theme';
import type { AiLog } from '@/types/admin';

import { vietnamDay } from '../operations/admin-dates';

import {
  logTitle,
  STATUS_LABELS,
  OUTCOME_LABELS,
  LogBadge,
  logDay,
  logTime,
} from './log-display';

interface Props {
  items: AiLog[];
  header: ReactNode;
  footer: ReactNode;
  refreshing: boolean;
  onRefresh: () => void;
  onEndReached: () => void;
}

// FlatList chỉ dựng các dòng gần vùng đang xem, kể cả khi đã tải nhiều trang.
export function LogTimeline({
  items,
  header,
  footer,
  refreshing,
  onRefresh,
  onEndReached,
}: Props) {
  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      ListHeaderComponent={<View>{header}</View>}
      ListFooterComponent={<View style={styles.footer}>{footer}</View>}
      refreshing={refreshing}
      onRefresh={onRefresh}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.25}
      renderItem={({ item, index }) => {
        const day = logDay(item.createdAt);
        const isFirst =
          index === 0 || day !== logDay(items[index - 1].createdAt);
        const isLast =
          index === items.length - 1 ||
          day !== logDay(items[index + 1].createdAt);
        return (
          <LogRow
            log={item}
            day={day}
            isFirst={isFirst}
            isLast={isLast}
          />
        );
      }}
    />
  );
}

function LogRow({
  log,
  day,
  isFirst,
  isLast,
}: {
  log: AiLog;
  day: string;
  isFirst: boolean;
  isLast: boolean;
}) {
  const date = day.split('-').reverse().join('/');
  const dayLabel =
    day === vietnamDay() ? 'HÔM NAY · ' + date.slice(0, 5) : date;
  const metadata = [
    log.requestId ? `Yêu cầu #${log.requestId}` : '',
    log.productId ? `Sản phẩm #${log.productId}` : '',
    log.model,
    log.status ? STATUS_LABELS[log.status] : OUTCOME_LABELS[log.outcome],
  ].filter(Boolean);
  return (
    <View>
      {isFirst && <Text style={styles.groupTitle}>{dayLabel}</Text>}
      <Pressable
        key={log.id}
        accessibilityRole="button"
        accessibilityHint={`Xem bản ghi #${log.id}`}
        onPress={() =>
          router.push({
            pathname: '/admin/logs/[id]',
            params: { id: log.id },
          })
        }
        style={({ pressed }) => [
          styles.logRow,
          isFirst ? styles.top : styles.divided,
          isLast && styles.bottom,
          (log.outcome === 'FAILURE' || log.status === 'FAILED') &&
            styles.logRowError,
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.logMeta}>
          <LogBadge log={log} />
          <Text style={styles.operation}>{log.operation}</Text>
          <Text style={styles.clock}>{logTime(log.createdAt)}</Text>
        </View>
        <Text style={styles.logTitle}>{logTitle(log)}</Text>
        <Text style={styles.logInfo}>{metadata.join(' · ')}</Text>
      </Pressable>
    </View>
  );
}
const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.xl,
  },
  footer: {
    gap: spacing.md,
    marginTop: spacing.md,
  },
  top: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  bottom: {
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
  },
  groupTitle: {
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    fontFamily: fonts.semiBold,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },

  logRow: {
    backgroundColor: colors.surface,
    gap: 5,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  divided: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  logRowError: { backgroundColor: '#FCF7F5' },
  pressed: { backgroundColor: colors.surfaceMuted },
  logMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  operation: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
  clock: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
  logTitle: {
    fontFamily: fonts.medium,
    fontSize: fontSize.base,
    color: colors.text,
  },
  logInfo: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
});
