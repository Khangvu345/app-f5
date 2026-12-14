import type { ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Header } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { colors, fontSize, fonts, spacing } from '@/theme';
import type { Page } from '@/types/admin';

interface Props {
  title: string;
  children: ReactNode;
  isHome?: boolean;
}

export function AdminScreen({ title, children, isHome }: Props) {
  return (
    <Screen isFlush edges={['left', 'right', 'bottom']}>
      <Header title={title} variant={isHome ? 'large' : 'bar'} />
      <ScrollView contentContainerStyle={adminStyles.content} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </Screen>
  );
}

interface QueryStateProps {
  isLoading: boolean;
  error: string;
  onRetry: () => void;
}

export function QueryState({ isLoading, error, onRetry }: QueryStateProps) {
  if (isLoading) return <ActivityIndicator color={colors.primary} />;
  if (!error) return null;
  return (
    <View style={adminStyles.stack}>
      <Text accessibilityRole="alert" style={adminStyles.error}>
        {error}
      </Text>
      <Button title="Thử lại" variant="secondary" onPress={onRetry} />
    </View>
  );
}

interface PaginationProps {
  page: Page<unknown>;
  onChange: (page: number) => void;
}

export function Pagination({ page, onChange }: PaginationProps) {
  if (page.total <= page.size && page.page === 0) return null;
  return (
    <View style={adminStyles.stack}>
      <Text style={adminStyles.text}>
        Trang {page.page + 1} · {page.total} kết quả
      </Text>
      {page.page > 0 ? (
        <Button title="Trang trước" variant="secondary" onPress={() => onChange(page.page - 1)} />
      ) : null}
      {(page.page + 1) * page.size < page.total ? (
        <Button title="Trang sau" variant="secondary" onPress={() => onChange(page.page + 1)} />
      ) : null}
    </View>
  );
}

export const adminStyles = StyleSheet.create({
  content: { padding: spacing.screen, gap: spacing.md },
  stack: { gap: spacing.sm },
  panel: { gap: spacing.sm, padding: spacing.md },
  heading: { fontFamily: fonts.semiBold, fontSize: fontSize.lg, color: colors.text },
  text: { fontFamily: fonts.regular, fontSize: fontSize.base, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: fontSize.sm, color: colors.textMuted },
  error: { fontFamily: fonts.medium, fontSize: fontSize.base, color: colors.danger },
});
