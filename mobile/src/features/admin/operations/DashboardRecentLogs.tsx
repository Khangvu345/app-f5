import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius } from '@/theme';
import type { AiLog, Page } from '@/types/admin';

import { LogBadge, logTitle } from '../logs/log-display';
import { QueryState } from '../shared/AdminScreen';

const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const logDateFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
});

function RecentLog({ log, divided }: { log: AiLog; divided: boolean }) {
  const timestamp = new Date(log.createdAt);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() =>
        router.push({ pathname: '/admin/logs/[id]', params: { id: log.id } })
      }
      style={({ pressed }) => [
        styles.logRow,
        divided && styles.divided,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.rowBody}>
        <View style={styles.badge}>
          <LogBadge log={log} />
        </View>
        <Text style={styles.rowTitle}>{logTitle(log)}</Text>
        <Text style={styles.muted}>
          {timeFormat.format(timestamp)} · {logDateFormat.format(timestamp)}
          {log.errorCode ? ` · ${log.errorCode}` : ''}
        </Text>
      </View>
      <Feather
        name="chevron-right"
        color={colors.textMuted}
        size={17}
      />
    </Pressable>
  );
}

interface Props {
  data?: Page<AiLog>;
  isLoading: boolean;
  error: string;
  onRetry: () => void;
}

export function DashboardRecentLogs({
  data,
  isLoading,
  error,
  onRetry,
}: Props) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text
          accessibilityRole="header"
          style={styles.sectionTitle}
        >
          Nhật ký gần đây
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/admin/logs')}
          hitSlop={8}
        >
          <Text style={styles.link}>Xem nhật ký</Text>
        </Pressable>
      </View>
      <QueryState
        isLoading={isLoading}
        error={error}
        onRetry={onRetry}
      />
      {!isLoading && !error && data ? (
        <View style={[styles.surface, styles.list]}>
          {data.items.length ? (
            data.items.slice(0, 3).map((log, index) => (
              <RecentLog
                key={log.id}
                log={log}
                divided={index > 0}
              />
            ))
          ) : (
            <Text style={styles.empty}>Chưa có bản ghi vận hành.</Text>
          )}
        </View>
      ) : null}
    </View>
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
  badge: { alignSelf: 'flex-start' },
  empty: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 13,
    padding: 16,
  },
  pressed: { opacity: 0.65 },
});
