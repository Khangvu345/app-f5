import { useEffect, useRef, useState } from 'react';
import { Alert, Modal, ScrollView, Text, View, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';
import { toApiError } from '@/utils/api-error';

import { historyDetail, historyPage } from '../services/result-api';
import {
  cachedResults,
  clearViews,
  currentSession,
  favourites,
  historyLabels,
  setFavourite,
} from '../services/result-storage';
import type { GiftResult, ProductSuggestion } from '../services/suggestions';
import { historyTitle, mergeHistory } from '../utils/history';

import { ResultViewer } from './ResultViewer';
import { SourceProductCard } from './SourceProductCard';

export function ResultHistory({ onClose }: { onClose: () => void }) {
  const [session] = useState(currentSession);
  const [labels, setLabels] = useState(new Map<string, string>());
  const [remoteError, setRemoteError] = useState('');
  const [localError, setLocalError] = useState('');
  const [likedError, setLikedError] = useState('');
  const [isLoadingLocal, setLoadingLocal] = useState(true);
  const [isRemoving, setRemoving] = useState(false);
  const opening = useRef(0);
  const [local, setLocal] = useState<GiftResult[]>([]);
  const [remote, setRemote] = useState<GiftResult[]>([]);
  const [liked, setLiked] = useState<ProductSuggestion[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [nextPage, setNextPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [isBusy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'remote' | 'local' | 'liked'>('remote');
  const [show, setShow] = useState<{ items: ProductSuggestion[]; title: string }>();
  useEffect(() => {
    let isLive = true;
    if (show) return;
    void historyLabels(session.profile)
      .then((map) => {
        if (isLive) setLabels(map);
      })
      .catch(() => {
        if (isLive) setLabels(new Map());
      });
    void Promise.all([
      cachedResults(session.profile)
        .then((rows) => {
          if (isLive) setLocal(mergeHistory([], rows));
        })
        .catch((e) => {
          if (isLive) {
            setLocal([]);
            setLocalError(toApiError(e).message);
          }
        }),
      favourites(session.profile)
        .then((items) => {
          if (isLive) setLiked(items);
        })
        .catch((e) => {
          if (isLive) {
            setLiked([]);
            setLikedError(toApiError(e).message);
          }
        }),
    ]).finally(() => {
      if (isLive) setLoadingLocal(false);
    });
    return () => {
      isLive = false;
    };
  }, [session, show]);
  useEffect(() => {
    let isLive = true;
    void historyPage(session, page)
      .then((r) => {
        if (isLive) {
          setRemote((v) => mergeHistory(page ? v : [], r.items));
          setTotal(r.total);
          setNextPage(page + 1);
        }
      })
      .catch((e) => {
        if (isLive) setRemoteError(toApiError(e).message);
      })
      .finally(() => {
        if (isLive) setBusy(false);
      });
    return () => {
      isLive = false;
    };
  }, [session, page, attempt]);
  async function remove(product: ProductSuggestion) {
    if (isRemoving) return;
    setRemoving(true);
    setError('');
    try {
      await setFavourite(session, product, false);
      setLiked((items) => items.filter((item) => item.productId !== product.productId));
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setRemoving(false);
    }
  }
  async function open(r: GiftResult, title: string) {
    const ticket = ++opening.current;
    setError('');
    try {
      const chosen = tab === 'remote' ? await historyDetail(session, r.requestId) : r;
      if (ticket !== opening.current) return;
      if (!chosen.suggestions.length) {
        setError('Lần gửi này chưa có sản phẩm.');
        return;
      }
      setShow({ items: chosen.suggestions, title });
    } catch (e) {
      if (ticket === opening.current) setError(toApiError(e).message);
    }
  }
  const rows = tab === 'remote' ? remote : local;
  const titles = rows.map((row) => historyTitle(row, labels));
  const counts = new Map<string, number>();
  for (const title of titles) counts.set(title, (counts.get(title) ?? 0) + 1);
  const problem =
    error || (tab === 'remote' ? remoteError : tab === 'local' ? localError : likedError);
  if (show) {
    return (
      <ResultViewer
        openDetail={tab === 'liked'}
        items={show.items}
        title={show.title}
        onClose={() => {
          setLocalError('');
          setLikedError('');
          setLoadingLocal(true);
          setShow(undefined);
        }}
      />
    );
  }
  return (
    <Modal visible onRequestClose={onClose} animationType="slide">
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <ScrollView contentContainerStyle={{ padding: spacing.screen, gap: 12 }}>
          <Text accessibilityRole="header" style={styles.heading}>
            Lịch sử và yêu thích
          </Text>
          <Button title="Đóng lịch sử" variant="secondary" onPress={onClose} />
          <View style={styles.tabs}>
            {(
              [
                ['remote', 'Lịch sử gợi ý'],
                ['local', 'Đã xem trên máy'],
                ['liked', 'Sản phẩm yêu thích'],
              ] as const
            ).map(([key, label]) => (
              <Pressable
                key={key}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === key }}
                style={[styles.tab, tab === key && styles.active]}
                onPress={() => {
                  opening.current++;
                  setTab(key);
                  setError('');
                }}
              >
                <Text style={[styles.tabText, tab === key && styles.activeText]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.hint}>
            {tab === 'remote'
              ? 'Từ máy chủ · Cần kết nối mạng để tải và mở kết quả.'
              : tab === 'local'
                ? 'Lưu trên thiết bị này · Có thể xem lại khi mất mạng.'
                : 'Các sản phẩm bạn đã yêu thích trên thiết bị này.'}
          </Text>
          {problem ? <Text accessibilityRole="alert">{problem}</Text> : null}
          {tab !== 'remote' && isLoadingLocal ? (
            <Text>Đang tải…</Text>
          ) : tab === 'liked' ? (
            liked.length ? (
              liked.map((p) => (
                <View key={p.productId} style={{ gap: spacing.xs }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={'Mở ' + p.title}
                    onPress={() => setShow({ items: [p], title: 'Sản phẩm yêu thích' })}
                  >
                    <SourceProductCard product={p} compact />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={'Bỏ yêu thích ' + p.title}
                    disabled={isRemoving}
                    style={styles.remove}
                    onPress={() => void remove(p)}
                  >
                    <Text style={styles.action}>♥ Bỏ yêu thích</Text>
                  </Pressable>
                </View>
              ))
            ) : !problem ? (
              <Text>Chưa có sản phẩm yêu thích.</Text>
            ) : null
          ) : rows.length ? (
            rows.map((r, index) => {
              const label = titles[index];
              const title = counts.get(label)! > 1 ? label + ' · Mục ' + (index + 1) : label;
              return (
                <Card key={r.requestId}>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.item}
                    onPress={() => void open(r, title)}
                  >
                    <Text style={styles.name}>{title}</Text>
                    <Text style={styles.hint}>{r.suggestions.length} món</Text>
                  </Pressable>
                </Card>
              );
            })
          ) : !problem ? (
            <Text>
              {tab === 'local'
                ? 'Chưa có kết quả trên máy này.'
                : isBusy
                  ? 'Đang tải…'
                  : 'Chưa có lần gửi nào.'}
            </Text>
          ) : null}
          {tab === 'remote' && (nextPage * 20 < total || !!remoteError) ? (
            <Button
              title={remoteError ? 'Thử tải lại' : 'Tải thêm'}
              disabled={isBusy}
              onPress={() => {
                setBusy(true);
                setRemoteError('');
                setError('');
                if (nextPage === page) setAttempt((n) => n + 1);
                else setPage(nextPage);
              }}
            />
          ) : null}
          <Button
            title="Xóa lịch sử thẻ đã xem trên máy"
            variant="secondary"
            onPress={() =>
              Alert.alert(
                'Xóa lịch sử thẻ đã xem?',
                'Các món này có thể xuất hiện lại trong danh sách mới.',
                [
                  { text: 'Hủy', style: 'cancel' },
                  {
                    text: 'Xóa lịch sử',
                    style: 'destructive',
                    onPress: () =>
                      void clearViews(session)
                        .then(() => setError('Đã xóa lịch sử thẻ đã xem.'))
                        .catch((e) => setError(toApiError(e).message)),
                  },
                ],
              )
            }
          />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.xs,
    borderRadius: radius.md,
  },
  tab: {
    flexGrow: 1,
    flexBasis: 86,
    minHeight: 48,
    padding: spacing.xs,
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  active: { backgroundColor: colors.primary },
  tabText: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
    textAlign: 'center',
    color: colors.textMuted,
  },
  activeText: { color: colors.primaryText },
  heading: { fontFamily: fonts.bold, fontSize: fontSize.xl, color: colors.text },
  item: { padding: spacing.md, gap: spacing.xs },
  name: { fontFamily: fonts.semiBold, color: colors.text, fontSize: fontSize.md },
  hint: { fontFamily: fonts.regular, color: colors.textMuted, fontSize: fontSize.sm },
  remove: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingHorizontal: spacing.sm,
  },
  action: { fontFamily: fonts.semiBold, color: colors.primary },
});
