import { useEffect, useState } from 'react';
import { Alert, Modal, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { toApiError } from '@/utils/api-error';

import { historyDetail, historyPage } from '../services/result-api';
import { cachedResults, clearViews, currentSession, favourites } from '../services/result-storage';
import type { GiftResult, ProductSuggestion } from '../services/suggestions';

import { ResultViewer } from './ResultViewer';

export function ResultHistory({ onClose }: { onClose: () => void }) {
  const [session] = useState(currentSession);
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
    void Promise.all([cachedResults(session.profile), favourites(session.profile)])
      .then(([results, fav]) => {
        if (isLive) {
          setLocal(results);
          setLiked(fav);
        }
      })
      .catch((e) => {
        if (isLive) setError(toApiError(e).message);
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
          setRemote((v) => (page ? [...v, ...r.items] : r.items));
          setTotal(r.total);
          setNextPage(page + 1);
        }
      })
      .catch((e) => {
        if (isLive) setError(toApiError(e).message);
      })
      .finally(() => {
        if (isLive) setBusy(false);
      });
    return () => {
      isLive = false;
    };
  }, [session, page, attempt]);
  async function open(r: GiftResult) {
    setError('');
    try {
      const chosen = tab === 'remote' ? await historyDetail(session, r.requestId) : r;
      if (!chosen.suggestions.length) {
        setError('Lần gửi này chưa có sản phẩm.');
        return;
      }
      setShow({ items: chosen.suggestions, title: 'Kết quả lần gửi ' + r.requestId });
    } catch (e) {
      setError(toApiError(e).message);
    }
  }
  if (show) {
    return (
      <ResultViewer
        openDetail={tab === 'liked'}
        items={show.items}
        title={show.title}
        onClose={() => setShow(undefined)}
      />
    );
  }
  return (
    <Modal visible onRequestClose={onClose} animationType="slide">
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
          <Text accessibilityRole="header">Lịch sử gợi ý</Text>
          <Button title="Đóng lịch sử" variant="secondary" onPress={onClose} />
          <View style={{ gap: 6 }}>
            {(
              [
                ['remote', 'Các lần gửi'],
                ['local', 'Kết quả trên máy'],
                ['liked', 'Sản phẩm yêu thích'],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                title={label}
                variant={tab === key ? 'primary' : 'secondary'}
                onPress={() => {
                  setTab(key);
                  setError('');
                }}
              />
            ))}
          </View>
          {error ? <Text accessibilityRole="alert">{error}</Text> : null}
          {tab === 'liked' ? (
            liked.length ? (
              liked.map((p) => (
                <Button
                  key={p.productId}
                  title={p.title}
                  onPress={() => setShow({ items: [p], title: 'Sản phẩm yêu thích' })}
                />
              ))
            ) : (
              <Text>Chưa có sản phẩm yêu thích.</Text>
            )
          ) : (
            (tab === 'remote' ? remote : local).map((r) => (
              <Button
                key={r.requestId}
                variant="secondary"
                title={`Lần gửi ${r.requestId} · ${r.createdAt ? new Date(r.createdAt).toLocaleDateString('vi-VN') + ' · ' : ''}${r.suggestions.length} món`}
                onPress={() => void open(r)}
              />
            ))
          )}
          {tab === 'local' && !local.length ? <Text>Chưa có kết quả trên máy này.</Text> : null}
          {tab === 'remote' && !remote.length ? (
            <Text>{isBusy ? 'Đang tải…' : 'Chưa có lần gửi nào được tải.'}</Text>
          ) : null}
          {tab === 'remote' && (remote.length < total || (!isBusy && nextPage === 0)) ? (
            <Button
              title={nextPage === page ? 'Thử tải lại' : 'Tải thêm'}
              disabled={isBusy}
              onPress={() => {
                setBusy(true);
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
