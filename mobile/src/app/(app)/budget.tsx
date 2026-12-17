import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { Header } from '@/components/ui/Header';
import { Loading } from '@/components/ui/Loading';
import { Screen } from '@/components/ui/Screen';
import { BudgetForm } from '@/features/budget/components/BudgetForm';
import { BudgetOverview } from '@/features/budget/components/BudgetOverview';
import { getBudgetSummary } from '@/services/storage/budget-read';
import { saveBudget } from '@/services/storage/budget-write';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize, spacing } from '@/theme';
import { BudgetError, type BudgetScope, type BudgetSummary } from '@/types/budget';

export default function BudgetScreen() {
  const { occurrence } = useLocalSearchParams<{ occurrence?: string }>();
  const profileKey = useAuthStore((state) => state.profile?.dbName);
  const year = new Date().getFullYear();
  const scope = useMemo<BudgetScope>(
    () =>
      occurrence === undefined
        ? { type: 'ANNUAL', scopeYear: year }
        : { type: 'EVENT', occurrenceId: typeof occurrence === 'string' ? occurrence : '' },
    [occurrence, year],
  );
  const scopeKey = scope.type === 'EVENT' ? `event:${scope.occurrenceId}` : `year:${year}`;

  return <ScopedBudget key={`${profileKey}:${scopeKey}`} scope={scope} />;
}

function ScopedBudget({ scope }: { scope: BudgetScope }) {
  const profile = useAuthStore((state) => state.profile);
  const status = useAuthStore((state) => state.status);
  const hydrate = useAuthStore((state) => state.hydrate);

  const [summary, setSummary] = useState<BudgetSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isFormVisible, setIsFormVisible] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const title =
    scope.type === 'EVENT' ? 'Ngân sách lần diễn ra' : `Ngân sách năm ${scope.scopeYear}`;

  const loadSummary = useCallback(
    async (isActive: () => boolean = () => true) => {
      if (!profile) return;

      setIsLoading(true);
      setError(null);
      setSummary(null);

      try {
        const result = await getBudgetSummary({
          profile,
          scope,
          currency: 'VND',
        });

        if (isActive()) {
          setSummary(result);
        }
      } catch (e: unknown) {
        if (isActive()) {
          setError(
            e instanceof BudgetError
              ? e.message
              : 'Không thể tải thông tin ngân sách. Vui lòng thử lại.',
          );
        }
      } finally {
        if (isActive()) {
          setIsLoading(false);
        }
      }
    },
    [profile, scope],
  );

  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      if (status === 'authenticated' && profile) {
        void loadSummary(() => isActive);
      }

      return () => {
        isActive = false;
      };
    }, [status, profile, loadSummary]),
  );

  const handleCreateBudget = () => {
    setIsEditing(false);
    setActionError(null);
    setIsFormVisible(true);
  };

  const handleEditBudget = () => {
    setIsEditing(true);
    setActionError(null);
    setIsFormVisible(true);
  };

  const handleSaveBudget = async (amountX100: string, alertThresholdPercent: number) => {
    if (!profile) return;

    setIsSaving(true);
    setActionError(null);

    try {
      await saveBudget({
        profile,
        scope,
        amountX100,
        currency: 'VND',
        alertThresholdPercent,
      });

      setIsFormVisible(false);
      setIsEditing(false);
      await loadSummary();
    } catch (e: unknown) {
      setActionError(
        e instanceof BudgetError ? e.message : 'Không thể lưu ngân sách. Vui lòng thử lại.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (status === 'loading') {
    return (
      <Screen isFlush edges={['left', 'right']}>
        <Header variant="bar" title="Ngân sách" />
        <Loading />
      </Screen>
    );
  }

  if (status === 'guest') {
    return (
      <Screen isFlush edges={['left', 'right']}>
        <Header variant="bar" title="Ngân sách" />
        <View style={styles.center}>
          <Text style={styles.title}>Đăng nhập để sử dụng ngân sách</Text>
          <Text style={styles.muted}>Tính năng ngân sách chỉ dành cho tài khoản đã đăng nhập.</Text>
          <Button title="Đăng nhập" onPress={() => router.push('/(auth)/login')} />
        </View>
      </Screen>
    );
  }

  if (status === 'error') {
    return (
      <Screen isFlush edges={['left', 'right']}>
        <Header variant="bar" title="Ngân sách" />
        <ErrorState
          message="Không thể tải hồ sơ. Vui lòng thử lại."
          onRetry={() => void hydrate()}
        />
      </Screen>
    );
  }

  if (isLoading || !profile) {
    return (
      <Screen isFlush edges={['left', 'right']}>
        <Header variant="bar" title="Ngân sách" />
        <Loading />
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen isFlush edges={['left', 'right']}>
        <Header variant="bar" title="Ngân sách" />
        <ErrorState message={error} onRetry={() => void loadSummary()} />
      </Screen>
    );
  }

  if (!summary) {
    return (
      <Screen isFlush edges={['left', 'right']}>
        <Header variant="bar" title="Ngân sách" />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen isFlush edges={['left', 'right']}>
      <Header variant="bar" title={title} />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {isFormVisible ? (
          <View style={styles.formContainer}>
            {actionError ? <Text style={styles.error}>{actionError}</Text> : null}

            <BudgetForm
              key={isEditing ? `edit-${summary.budgetAmountX100}` : 'create'}
              initialAmountX100={isEditing ? summary.budgetAmountX100 : null}
              initialThreshold={isEditing ? summary.alertThresholdPercent : 80}
              isSaving={isSaving}
              onSubmit={handleSaveBudget}
              onCancel={() => {
                setIsFormVisible(false);
                setActionError(null);
              }}
            />
          </View>
        ) : (
          <BudgetOverview
            summary={summary}
            onCreateBudget={handleCreateBudget}
            onEditBudget={handleEditBudget}
          />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.screen,
    gap: spacing.md,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.screen,
    gap: spacing.md,
  },
  formContainer: {
    gap: spacing.md,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: fontSize.xl,
    color: colors.text,
  },
  muted: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  error: {
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
    color: colors.danger,
  },
});
