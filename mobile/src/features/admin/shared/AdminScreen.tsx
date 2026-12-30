import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { colors, fontSize, fonts, spacing } from '@/theme';
import type { Page } from '@/types/admin';

import { AdminTabs } from './AdminTabs';

interface Props {
  title: string;
  children: ReactNode;
  isHome?: boolean;
  subtitle?: string;
  action?: ReactNode;
  detail?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  hasOwnList?: boolean;
}

export function AdminScreen({
  title,
  children,
  isHome,
  subtitle,
  action,
  detail,
  onRefresh,
  refreshing,
  hasOwnList,
}: Props) {
  const caption = subtitle ? (
    <Text style={adminStyles.muted}>{subtitle}</Text>
  ) : null;
  return (
    <Screen isFlush>
      <View style={styles.main}>
        <View style={styles.header}>
          {detail && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Quay lại"
              hitSlop={8}
              style={styles.back}
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace('/admin')
              }
            >
              <Feather
                name="chevron-left"
                size={23}
                color={colors.text}
              />
            </Pressable>
          )}
          <View style={styles.titles}>
            {isHome && caption}
            <Text
              accessibilityRole="header"
              style={[styles.title, detail && styles.smallTitle]}
            >
              {title}
            </Text>
            {!isHome && caption}
          </View>
          {action}
        </View>
        {hasOwnList ? (
          children
        ) : (
          <ScrollView
            contentContainerStyle={adminStyles.content}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={!!refreshing}
                  onRefresh={onRefresh}
                  tintColor={colors.primary}
                />
              ) : undefined
            }
          >
            {children}
          </ScrollView>
        )}
      </View>
      {!detail && <AdminTabs />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  main: {
    flex: 1,
    backgroundColor: colors.background,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.md,
    paddingBottom: 14,
  },
  titles: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: fontSize.xl,
    lineHeight: 31,
    color: colors.text,
  },
  smallTitle: {
    fontSize: 18,
    lineHeight: 25,
  },
  back: {
    paddingVertical: 10,
    paddingRight: 6,
    marginLeft: -4,
  },
});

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
      <Text
        accessibilityRole="alert"
        style={adminStyles.error}
      >
        {error}
      </Text>
      <Button
        title="Thử lại"
        variant="secondary"
        onPress={onRetry}
      />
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
        <Button
          title="Trang trước"
          variant="secondary"
          onPress={() => onChange(page.page - 1)}
        />
      ) : null}
      {(page.page + 1) * page.size < page.total ? (
        <Button
          title="Trang sau"
          variant="secondary"
          onPress={() => onChange(page.page + 1)}
        />
      ) : null}
    </View>
  );
}

export const adminStyles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  stack: { gap: spacing.sm },
  panel: {
    gap: spacing.sm,
    padding: spacing.md,
  },
  heading: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.lg,
    color: colors.text,
  },
  text: {
    fontFamily: fonts.regular,
    fontSize: fontSize.base,
    color: colors.text,
  },
  muted: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  error: {
    fontFamily: fonts.medium,
    fontSize: fontSize.base,
    color: colors.danger,
  },
});
