import { router } from 'expo-router';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Loading } from '@/components/ui/Loading';
import { colors, fonts, fontSize, spacing } from '@/theme';

import { useUpcomingOccurrences } from '../hooks/useCalendar';

import { OccurrenceRow } from './OccurrenceRow';

/** Danh sách sự kiện sắp tới từ hôm nay, gần đến xa, độc lập với tháng đang xem trên lưới. */
export function UpcomingList() {
  const { state, reload, loadMore } = useUpcomingOccurrences();

  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') return <ErrorState message={state.message} onRetry={reload} />;

  const { today, items, throughYear, hasMore } = state.data;
  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <OccurrenceRow item={item} today={today} />}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      ListEmptyComponent={
        <EmptyState
          icon="calendar-outline"
          title="Chưa có sự kiện sắp tới"
          description="Thêm sinh nhật, kỷ niệm hay ngày lễ để không bỏ lỡ dịp nào."
          actionTitle="Thêm sự kiện"
          onAction={() => router.push('/events/new')}
        />
      }
      ListFooterComponent={
        <View style={styles.footer}>
          <Text style={styles.muted}>{`Đang hiện đến hết năm ${throughYear}`}</Text>
          {hasMore ? (
            <Button
              title={`Xem thêm năm ${throughYear + 1}`}
              variant="secondary"
              onPress={loadMore}
            />
          ) : null}
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.screen, paddingTop: spacing.sm, gap: spacing.sm, paddingBottom: 96 },
  footer: { gap: spacing.sm, paddingTop: spacing.sm },
  muted: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
