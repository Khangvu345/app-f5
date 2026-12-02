import { router } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { Loading } from '@/components/ui/Loading';
import { TextField } from '@/components/ui/TextField';
import { ProgressBar } from '@/features/events/components/ProgressBar';
import { useProfileQuery } from '@/features/events/hooks/useProfileQuery';
import { getBudgetSummary } from '@/services/storage/budget-read';
import { saveBudget } from '@/services/storage/budget-write';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize, spacing } from '@/theme';
import {
  BudgetError,
  DEFAULT_BUDGET_ALERT_THRESHOLD,
  type BudgetScope,
  type BudgetSummary,
} from '@/types/budget';
import type { LocalProfile } from '@/types/local-storage';

interface BudgetFields {
  amount: string;
  currency: string;
  threshold: string;
}

function splitMoneyX100(amount: string) {
  const digits = amount.padStart(3, '0');
  return {
    whole: digits.slice(0, -2),
    fraction: digits.slice(-2).replace(/0+$/, ''),
  };
}

function formatMoneyX100(amount: string, currency: string) {
  const { whole, fraction } = splitMoneyX100(amount);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const value = fraction === '' ? grouped : `${grouped},${fraction}`;
  return currency === 'VND' ? `${value}đ` : `${value} ${currency}`;
}

function parseBudgetAmount(value: string) {
  const parts = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:[,.](\d{1,2}))?$/.exec(value.trim());
  if (parts === null) {
    throw new BudgetError('INVALID_AMOUNT', 'Nhập số tiền với tối đa 2 chữ số thập phân.');
  }
  const amount = parts[1].replace(/\./g, '') + (parts[2] ?? '').padEnd(2, '0');
  return amount.replace(/^0+(?=\d)/, '');
}

export function BudgetCard({ scope }: { scope: BudgetScope | null }) {
  const profile = useAuthStore((state) => state.profile);
  const status = useAuthStore((state) => state.status);
  const accountId = useAuthStore((state) => state.user?.id);
  const scopeYear = scope?.type === 'ANNUAL' ? scope.scopeYear : null;
  const occurrenceId = scope?.type === 'EVENT' ? scope.occurrenceId : null;
  const activeScope = useMemo<BudgetScope | null>(() => {
    if (scopeYear !== null) return { type: 'ANNUAL', scopeYear };
    if (occurrenceId !== null) return { type: 'EVENT', occurrenceId };
    return null;
  }, [scopeYear, occurrenceId]);
  if (!profile) return null;
  if (status === 'guest') {
    return (
      <Card style={styles.card}>
        <Button
          title="Đăng nhập để xem ngân sách"
          variant="secondary"
          onPress={() => router.push('/(auth)/login')}
        />
      </Card>
    );
  }
  if (status !== 'authenticated' || !accountId || accountId !== profile.serverUserId) {
    return null;
  }
  if (!activeScope) {
    return (
      <Card style={styles.card}>
        <Text style={styles.muted}>Cần có lần diễn ra để đặt ngân sách cho dịp này.</Text>
      </Card>
    );
  }
  return (
    <AccountBudgetCard
      key={`${profile.dbName}:${accountId}:${activeScope.type}:${scopeYear ?? occurrenceId}`}
      profile={profile}
      scope={activeScope}
    />
  );
}

function AccountBudgetCard({ profile, scope }: { profile: LocalProfile; scope: BudgetScope }) {
  const load = useCallback(
    (activeProfile: LocalProfile) => getBudgetSummary({ profile: activeProfile, scope }),
    [scope],
  );
  const { state, reload } = useProfileQuery(load);
  const title = scope.type === 'ANNUAL' ? `Ngân sách năm ${scope.scopeYear}` : 'Ngân sách sự kiện';

  return (
    <Card style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      {state.status === 'loading' ? <Loading /> : null}
      {state.status === 'error' ? <ErrorState message={state.message} onRetry={reload} /> : null}
      {state.status === 'ready' ? (
        <BudgetContent profile={profile} budget={state.data} onSaved={reload} />
      ) : null}
    </Card>
  );
}

function BudgetContent({
  profile,
  budget,
  onSaved,
}: {
  profile: LocalProfile;
  budget: BudgetSummary;
  onSaved: () => void;
}) {
  const [fields, setFields] = useState<BudgetFields | null>(null);
  const [error, setError] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const saving = useRef(false);
  const {
    actualSpendX100,
    budgetAmountX100,
    currency,
    percent,
    alert: isAlert,
    alertThresholdPercent,
  } = budget;

  function edit() {
    const amount = budgetAmountX100 === null ? null : splitMoneyX100(budgetAmountX100);
    const value = amount === null ? '' : [amount.whole, amount.fraction].filter(Boolean).join(',');
    setError(undefined);
    setFields({ amount: value, currency, threshold: String(alertThresholdPercent ?? '') });
  }

  async function submit() {
    if (!fields || saving.current) return;
    saving.current = true;
    setIsSaving(true);
    setError(undefined);
    try {
      const threshold = fields.threshold.trim();
      if (threshold !== '' && !/^\d+$/.test(threshold)) {
        throw new BudgetError('INVALID_THRESHOLD', 'Nhập ngưỡng cảnh báo nguyên từ 1 đến 100.');
      }
      await saveBudget({
        profile,
        scope: budget.scope,
        amountX100: parseBudgetAmount(fields.amount),
        currency: fields.currency.trim().toUpperCase(),
        alertThresholdPercent:
          threshold === '' ? DEFAULT_BUDGET_ALERT_THRESHOLD : Number(threshold),
      });
      setFields(null);
      onSaved();
    } catch (cause) {
      setError(
        cause instanceof BudgetError
          ? cause.message
          : 'Không lưu được ngân sách. Vui lòng thử lại.',
      );
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }

  if (fields !== null) {
    return (
      <>
        <TextField
          label="Số tiền ngân sách"
          value={fields.amount}
          keyboardType="decimal-pad"
          placeholder="Ví dụ: 500.000"
          maxLength={25}
          editable={!isSaving}
          onChangeText={(amount) => setFields({ ...fields, amount })}
        />
        <TextField
          label="Mã tiền tệ"
          value={fields.currency}
          placeholder="VND"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={3}
          editable={!isSaving}
          onChangeText={(value) => setFields({ ...fields, currency: value })}
        />
        <TextField
          label="Ngưỡng cảnh báo (%)"
          hint={`Bỏ trống để dùng ngưỡng ${DEFAULT_BUDGET_ALERT_THRESHOLD}%.`}
          value={fields.threshold}
          keyboardType="number-pad"
          placeholder={String(DEFAULT_BUDGET_ALERT_THRESHOLD)}
          maxLength={3}
          editable={!isSaving}
          onChangeText={(threshold) => setFields({ ...fields, threshold })}
        />
        {error ? <Text style={styles.alert}>{error}</Text> : null}
        <Button title="Lưu ngân sách" loading={isSaving} onPress={() => void submit()} />
        <Button
          title="Hủy"
          variant="secondary"
          disabled={isSaving}
          onPress={() => setFields(null)}
        />
      </>
    );
  }

  const spent = formatMoneyX100(actualSpendX100, currency);
  const period = budget.scope.type === 'ANNUAL' ? 'năm' : 'sự kiện';
  return (
    <>
      {budgetAmountX100 !== null && percent !== null ? (
        <>
          <View style={styles.row}>
            <Text style={styles.muted}>
              {`Đã chi ${spent} / ${formatMoneyX100(budgetAmountX100, currency)}`}
            </Text>
            <Text style={styles.title}>{`${percent}%`}</Text>
          </View>
          <ProgressBar
            percent={percent}
            label={`Đã chi ${percent}% ngân sách ${period}`}
            tone={isAlert ? 'danger' : 'primary'}
          />
          {isAlert ? (
            <Text accessibilityRole="alert" style={styles.alert}>
              {`Đã đạt ngưỡng cảnh báo ${alertThresholdPercent}%.`}
            </Text>
          ) : (
            <Text style={styles.muted}>{`Ngưỡng cảnh báo ${alertThresholdPercent}%`}</Text>
          )}
        </>
      ) : (
        <Text style={styles.muted}>{`Đã chi ${spent}. Chưa đặt ngân sách.`}</Text>
      )}
      <Button
        title={budgetAmountX100 === null ? 'Đặt ngân sách' : 'Sửa ngân sách'}
        variant="secondary"
        onPress={edit}
      />
    </>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.md, gap: spacing.sm + 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: spacing.sm },
  title: { fontFamily: fonts.semiBold, fontSize: fontSize.md, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: fontSize.sm, color: colors.textMuted },
  alert: { fontFamily: fonts.semiBold, fontSize: fontSize.sm, color: colors.danger },
});
