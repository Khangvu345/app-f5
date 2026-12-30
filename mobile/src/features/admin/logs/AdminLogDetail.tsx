import { Feather } from '@expo/vector-icons';
import { setStringAsync } from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { adminApi } from '@/services/api/admin.api';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';
import type { AccountRequest } from '@/types/account';

import { AdminScreen, QueryState } from '../shared/AdminScreen';
import { useAdminQuery } from '../shared/use-admin-query';

import { formatLogDateTime, getLogDetailRows } from './log-details';
import { LogBadge, logTitle } from './log-display';

export function AdminLogDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [notice, setNotice] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);
  const load = useCallback(
    (session: AccountRequest) => adminApi.log(session, id),
    [id],
  );
  const query = useAdminQuery(load);
  const log = !query.isLoading && !query.error ? query.data : undefined;
  const requestId = log?.requestId;
  const rows = log ? getLogDetailRows(log, isExpanded) : [];

  const copyId = async () => {
    if (!requestId) return;

    const copyFailure = 'Không thể sao chép mã yêu cầu.';
    try {
      const isCopied = await setStringAsync(requestId);
      setNotice(isCopied ? 'Đã sao chép mã yêu cầu.' : copyFailure);
    } catch {
      setNotice(copyFailure);
    }
  };

  return (
    <AdminScreen
      title="Chi tiết nhật ký"
      detail
      action={
        requestId ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sao chép mã yêu cầu"
            onPress={() => void copyId()}
            hitSlop={8}
            style={({ pressed }) => [
              styles.copyIcon,
              pressed && styles.pressed,
            ]}
          >
            <Feather
              name="copy"
              size={21}
              color={colors.text}
            />
          </Pressable>
        ) : undefined
      }
    >
      <QueryState
        isLoading={query.isLoading}
        error={query.error}
        onRetry={query.reload}
      />
      {log ? (
        <>
          <View style={styles.summary}>
            <View style={styles.logMeta}>
              <LogBadge log={log} />
              <Text style={styles.operation}>{log.operation}</Text>
            </View>
            <Text style={styles.title}>{logTitle(log)}</Text>
            <Text style={styles.timestamp}>
              {formatLogDateTime(log.createdAt)} · #{log.id}
            </Text>
          </View>
          <View style={styles.dataCard}>
            {rows.map(({ label, value }, index) => {
              const shouldShowFailure =
                label === 'Trạng thái' && log.outcome === 'FAILURE';

              return (
                <View
                  key={label}
                  style={[styles.dataRow, index > 0 && styles.divider]}
                >
                  <Text style={styles.label}>{label}</Text>
                  <Text
                    style={[
                      styles.value,
                      shouldShowFailure && styles.failure,
                    ]}
                    selectable
                  >
                    {value}
                  </Text>
                </View>
              );
            })}
            <Pressable
              style={[styles.dataRow, styles.divider]}
              accessibilityRole="button"
              accessibilityState={{ expanded: isExpanded }}
              onPress={() => setIsExpanded(!isExpanded)}
            >
              <Text style={styles.more}>Thông tin kỹ thuật</Text>
              <Feather
                name={isExpanded ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={colors.primary}
              />
            </Pressable>
          </View>
          {log.errorCode ? (
            <View style={styles.errorSection}>
              <Text style={styles.errorTitle}>Nội dung lỗi</Text>
              <Text
                selectable
                style={styles.errorCode}
              >
                {log.errorCode}
              </Text>
            </View>
          ) : null}
          {requestId ? (
            <View style={styles.actions}>
              <View style={styles.action}>
                <Button
                  title="Sao chép mã"
                  variant="secondary"
                  onPress={() => void copyId()}
                />
              </View>
              <View style={styles.action}>
                <Button
                  title="Lọc theo yêu cầu"
                  onPress={() =>
                    router.replace({
                      pathname: '/admin/logs',
                      params: { requestId },
                    })
                  }
                />
              </View>
            </View>
          ) : null}
          {notice ? (
            <Text
              accessibilityLiveRegion="polite"
              style={styles.timestamp}
            >
              {notice}
            </Text>
          ) : null}
        </>
      ) : null}
    </AdminScreen>
  );
}

const styles = StyleSheet.create({
  more: {
    fontFamily: fonts.semiBold,
    color: colors.primary,
    fontSize: fontSize.sm,
  },
  failure: { color: colors.danger },
  summary: {
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.sm,
  },
  copyIcon: {
    padding: spacing.sm,
    borderRadius: radius.sm,
    marginRight: -spacing.sm,
  },
  pressed: { backgroundColor: colors.surfaceMuted },
  logMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  operation: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: fontSize.lg,
    color: colors.text,
  },
  timestamp: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  dataCard: {
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  dataRow: {
    minHeight: 42,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.divider },
  label: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  value: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
    color: colors.text,
    textAlign: 'right',
  },
  errorSection: { gap: spacing.sm },
  errorTitle: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    color: colors.text,
  },
  errorCode: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.text,
    color: colors.surface,
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
  },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1 },
});
