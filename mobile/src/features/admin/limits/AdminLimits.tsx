import { Feather } from '@expo/vector-icons';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui/Badge';
import { adminApi } from '@/services/api/admin.api';
import { colors, fonts, radius } from '@/theme';
import type { AccountRequest } from '@/types/account';
import type { LimitKey, PlanLimit } from '@/types/admin';
import type { User } from '@/types/auth';

import { vietnamDay } from '../operations/admin-dates';
import { AdminScreen, QueryState } from '../shared/AdminScreen';
import { summarizeCost } from '../shared/ai-cost';
import { useAdminQuery, useAdminSession } from '../shared/use-admin-query';

import { PremiumLimitForm } from './PremiumLimitForm';
import { PriceSettings } from './PriceSettings';

const numberFormat = new Intl.NumberFormat('vi-VN');

function valueFor(
  limits: PlanLimit[],
  plan: User['planType'],
  key: LimitKey,
) {
  return limits.find(
    (limit) => limit.planType === plan && limit.limitKey === key,
  )?.limitValue;
}

interface LimitRowProps {
  limits: PlanLimit[];
  plan: User['planType'];
  onEdit?: () => void;
}

function LimitRow({ limits, plan, onEdit }: LimitRowProps) {
  const requests = valueFor(limits, plan, 'ai_requests_per_day');
  const suggestions = valueFor(limits, plan, 'ai_suggestions_per_request');
  const details = (
    <>
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle}>
          Tài khoản {plan === 'FREE' ? 'Free' : 'Premium'}
        </Text>
        <Text style={styles.muted}>
          {suggestions === null || suggestions === undefined
            ? 'Chưa đặt số món mỗi lượt'
            : `${suggestions} món/lượt`}
        </Text>
      </View>
      <Text style={styles.limitValue}>
        {requests === null || requests === undefined
          ? 'Chưa cấu hình'
          : `${numberFormat.format(requests)} lượt/ngày`}
      </Text>
      {onEdit ? (
        <Feather
          name="chevron-right"
          size={17}
          color={colors.textMuted}
        />
      ) : null}
    </>
  );

  if (onEdit) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Sửa hạn mức Premium"
        onPress={onEdit}
        style={({ pressed }) => [
          styles.row,
          styles.divided,
          pressed && styles.pressed,
        ]}
      >
        {details}
      </Pressable>
    );
  }

  return <View style={styles.row}>{details}</View>;
}

export function AdminLimits() {
  const load = useCallback(
    (session: AccountRequest) => adminApi.limits(session),
    [],
  );
  const loadUsage = useCallback(async (session: AccountRequest) => {
    const today = vietnamDay();
    const month = today.slice(0, 7);
    const rows = await adminApi.stats(session, {
      from: `${month}-01`,
      to: today,
    });
    const requests = rows.reduce((sum, row) => sum + row.requests, 0);
    return { month, requests, cost: summarizeCost(rows) };
  }, []);
  const query = useAdminQuery(load);
  const pricing = useAdminQuery(adminApi.config);
  const usage = useAdminQuery(loadUsage);
  const session = useAdminSession();
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<PlanLimit[]>();
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const limits = query.data;
  const month = usage.data?.month ?? vietnamDay().slice(0, 7);
  const [year, monthNumber] = month.split('-');
  const editPremium = () => {
    setNotice('');
    setEditing(limits);
    // Mỗi lần mở tạo lại biểu mẫu, tránh giữ bản nháp đã hủy.
    setEditorKey((key) => key + 1);
    setIsEditorOpen(true);
  };

  return (
    <AdminScreen
      title="Hạn mức AI"
      subtitle={`Kỳ tháng ${monthNumber}/${year} · Giờ Việt Nam`}
      onRefresh={() => {
        query.reload();
        usage.reload();
        pricing.reload();
      }}
      refreshing={
        query.isRefreshing || usage.isRefreshing || pricing.isRefreshing
      }
    >
      <View style={[styles.surface, styles.usagePanel]}>
        <Text style={styles.muted}>Đã dùng tháng này</Text>
        <QueryState
          isLoading={usage.isLoading}
          error={usage.error}
          onRetry={usage.reload}
        />
        {usage.data && !usage.isLoading && !usage.error ? (
          <>
            <Text style={styles.usageTotal}>
              {numberFormat.format(usage.data.requests)}
              <Text style={styles.unit}> lượt</Text>
            </Text>
            <View style={styles.usageCost}>
              <Text style={styles.muted}>{usage.data.cost.detail}</Text>
              <Text style={styles.limitValue}>{usage.data.cost.total}</Text>
            </View>
          </>
        ) : null}
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text
            accessibilityRole="header"
            style={styles.sectionTitle}
          >
            Hạn mức
          </Text>
          {limits && session && !query.isLoading && !query.error ? (
            <Pressable
              accessibilityRole="button"
              onPress={editPremium}
              hitSlop={8}
            >
              <Text style={styles.link}>Sửa</Text>
            </Pressable>
          ) : null}
        </View>
        <QueryState
          isLoading={query.isLoading}
          error={query.error}
          onRetry={query.reload}
        />
        {notice ? (
          <Text
            accessibilityLiveRegion="polite"
            style={styles.notice}
          >
            {notice}
          </Text>
        ) : null}
        {limits && session && !query.isLoading && !query.error ? (
          <View style={styles.surface}>
            <LimitRow
              limits={limits}
              plan="FREE"
            />
            <LimitRow
              limits={limits}
              plan="PREMIUM"
              onEdit={editPremium}
            />
          </View>
        ) : null}
      </View>

      <View style={styles.section}>
        <Text
          accessibilityRole="header"
          style={styles.sectionTitle}
        >
          Khi đạt hạn mức
        </Text>
        <View style={[styles.surface, styles.row]}>
          <View style={styles.rowBody}>
            <Text style={styles.rowTitle}>Tự động chặn yêu cầu mới</Text>
            <Text style={styles.muted}>
              Người dùng thấy thông báo hết lượt trong ngày
            </Text>
          </View>
          <Badge
            label="Tự động"
            tone="primary"
          />
        </View>
      </View>

      <QueryState
        isLoading={pricing.isLoading}
        error={pricing.error}
        onRetry={pricing.reload}
      />
      {pricing.data && session ? (
        <PriceSettings
          key={pricing.data.model}
          config={pricing.data}
          session={session}
          onSave={pricing.setData}
        />
      ) : null}
      {editing && session ? (
        <PremiumLimitForm
          key={editorKey}
          isVisible={isEditorOpen}
          initialRequests={valueFor(
            editing,
            'PREMIUM',
            'ai_requests_per_day',
          )}
          initialSuggestions={valueFor(
            editing,
            'PREMIUM',
            'ai_suggestions_per_request',
          )}
          session={session}
          onClose={() => setIsEditorOpen(false)}
          onSave={(savedLimits) => {
            setIsEditorOpen(false);
            setNotice('Đã lưu hạn mức Premium.');
            query.setData(savedLimits);
          }}
        />
      ) : null}
    </AdminScreen>
  );
}

const styles = StyleSheet.create({
  surface: {
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
  },
  usagePanel: {
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 8,
  },
  muted: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
  },
  usageTotal: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 26,
    lineHeight: 34,
  },
  unit: {
    color: colors.textMuted,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  usageCost: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  section: { gap: 10 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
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
    fontSize: 13,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 60,
    gap: 10,
  },
  rowBody: {
    flex: 1,
    gap: 3,
  },
  rowTitle: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 19,
  },
  limitValue: {
    flexShrink: 1,
    color: colors.primary,
    fontFamily: fonts.semiBold,
    fontSize: 13,
  },
  divided: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  notice: {
    color: colors.primaryDark,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  pressed: { opacity: 0.65 },
});
