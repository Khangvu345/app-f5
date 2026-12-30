import { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { listRecipientItems } from '@/features/recipients/api/recipients.api';
import type { RecipientListItem } from '@/features/recipients/types/recipients.types';
import { toApiError } from '@/utils/api-error';

import { sendFeedback } from '../services/result-api';
import {
  confirmedHidden,
  rememberFeedback,
  contextFor,
  currentSession,
  favourites,
  isGiven,
  recipientOccasions,
  type OccasionChoice,
  productHistory,
  saveIdea,
  savedDestination,
  savedGift,
  seeCard,
  setFavourite,
  unsaveIdea,
  type Destination,
} from '../services/result-storage';
import type { ProductSuggestion } from '../services/suggestions';

import { SourceProductCard } from './SourceProductCard';
import { ViewableProducts } from './ViewableProducts';

interface Props {
  items: ProductSuggestion[];
  destination?: Destination | null;
  openDetail?: boolean;
  onClose: () => void;
  title: string;
}
export function ResultViewer({ items, destination, onClose, title, openDetail = false }: Props) {
  const [session] = useState(currentSession);
  const [dest, setDest] = useState(destination ?? null);
  const [fav, setFav] = useState<string[]>([]);
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<Awaited<ReturnType<typeof productHistory>>>();
  const [detail, setDetail] = useState<ProductSuggestion | undefined>(
    openDetail ? items[0] : undefined,
  );
  const [hidden, setHidden] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState<string[]>();
  const [feedback, setFeedback] = useState<ProductSuggestion>();
  const [error, setError] = useState('');
  const [isBusy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [choosing, setChoosing] = useState<ProductSuggestion>();
  const [people, setPeople] = useState<RecipientListItem[]>([]);
  const [person, setPerson] = useState<RecipientListItem>();
  const [occasion, setOccasion] = useState('');
  const [occurrenceId, setOccurrenceId] = useState<string | null>(null);
  const [choices, setChoices] = useState<OccasionChoice[]>([]);
  const [selectedHistory, setSelectedHistory] =
    useState<Awaited<ReturnType<typeof productHistory>>>();
  useEffect(() => {
    let isLive = true;
    if (!person) return;
    void Promise.all([
      recipientOccasions(session.profile, person.id),
      productHistory(session.profile, person.id),
    ])
      .then(([items, history]) => {
        if (isLive) {
          setChoices(items);
          setSelectedHistory(history);
        }
      })
      .catch((e) => {
        if (isLive) setError(toApiError(e).message);
      });
    return () => {
      isLive = false;
    };
  }, [person, session]);
  const [overrides, setOverrides] = useState<Record<string, Destination>>({});
  const requestId = items[0]?.requestId;
  useEffect(() => {
    let isLive = true;
    if (destination || !requestId || items.some((p) => p.requestId !== requestId)) return;
    void contextFor(session.profile, requestId)
      .then((d) => {
        if (isLive) setDest(d);
      })
      .catch((e) => {
        if (isLive) setError(toApiError(e).message);
      });
    return () => {
      isLive = false;
    };
  }, [destination, items, requestId, session]);
  useEffect(() => {
    let isLive = true;
    async function load() {
      const liked = await favourites(session.profile);
      const statuses: Record<string, string> = {};
      for (const p of items) {
        const d =
          overrides[p.suggestionId] ??
          dest ??
          (await savedDestination(session.profile, p.suggestionId));
        if (d) {
          const g = await savedGift(session.profile, d, p);
          if (g) statuses[p.suggestionId] = g.status;
        }
      }

      if (isLive) {
        setFav(liked.map((p) => p.productId));
        setSaved(statuses);
      }
    }
    void load().catch((e) => {
      if (isLive) setError(toApiError(e).message);
    });
    return () => {
      isLive = false;
    };
  }, [items, session, revision, dest, overrides]);
  useEffect(() => {
    let isLive = true;
    if (!dest) return;
    void productHistory(session.profile, dest.recipientId)
      .then((h) => {
        if (isLive) setHistory(h);
      })
      .catch((e) => {
        if (isLive) setError(toApiError(e).message);
      });
    return () => {
      isLive = false;
    };
  }, [dest, session]);
  useEffect(() => {
    let isLive = true;
    if (!requestId) return;
    void confirmedHidden(session.profile, requestId)
      .then((rows) => {
        if (isLive) setSubmitted(rows.map((r) => r.suggestion_id));
      })
      .catch((e) => {
        if (isLive) setError(toApiError(e).message);
      });
    return () => {
      isLive = false;
    };
  }, [session, requestId]);
  async function act(work: () => Promise<void>) {
    if (isBusy) return;
    setBusy(true);
    setError('');
    try {
      await work();
      setRevision((v) => v + 1);
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }
  async function beginSave(p: ProductSuggestion) {
    const d =
      overrides[p.suggestionId] ??
      dest ??
      (await contextFor(session.profile, p.requestId)) ??
      (await savedDestination(session.profile, p.suggestionId));
    if (!d) {
      setPeople(await listRecipientItems(session.profile));
      setPerson(undefined);
      setOccasion('');
      setChoosing(p);
      return;
    }
    setOverrides((v) => ({ ...v, [p.suggestionId]: d }));
    if (saved[p.suggestionId] === 'IDEA') {
      Alert.alert('Bỏ lưu ý tưởng?', p.title, [
        { text: 'Giữ lại', style: 'cancel' },
        { text: 'Bỏ lưu', onPress: () => void act(() => unsaveIdea(session, d, p)) },
      ]);
    } else await saveIdea(session, d, p);
  }
  function hide(p: ProductSuggestion) {
    setDetail(undefined);
    setFeedback(p);
    setHidden((v) => [...v, p.suggestionId]);
  }
  const actions = (p: ProductSuggestion) => (
    <View style={{ gap: 6 }}>
      <Button
        title={fav.includes(p.productId) ? 'Bỏ yêu thích' : 'Yêu thích'}
        variant="secondary"
        disabled={isBusy}
        onPress={() => void act(() => setFavourite(session, p, !fav.includes(p.productId)))}
      />
      <Button
        title={
          saved[p.suggestionId] === 'IDEA'
            ? 'Bỏ lưu ý tưởng'
            : saved[p.suggestionId]
              ? 'Đã lưu trong sổ quà'
              : 'Lưu ý tưởng'
        }
        disabled={isBusy || (!!saved[p.suggestionId] && saved[p.suggestionId] !== 'IDEA')}
        onPress={() => void act(() => beginSave(p))}
      />
      <Button title="Không phù hợp" variant="secondary" disabled={isBusy} onPress={() => hide(p)} />
    </View>
  );
  function close() {
    if (isBusy) return;
    if (choosing) setChoosing(undefined);
    else if (feedback) {
      setHidden((v) => v.filter((id) => id !== feedback.suggestionId));
      setFeedback(undefined);
    } else if (detail && !openDetail) setDetail(undefined);
    else onClose();
  }
  return (
    <Modal visible onRequestClose={close} animationType="slide">
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <View style={{ padding: 12, gap: 8 }}>
            <Text accessibilityRole="header">
              {choosing
                ? 'Chọn nơi lưu'
                : feedback
                  ? 'Phản hồi'
                  : detail
                    ? 'Chi tiết sản phẩm'
                    : title}
            </Text>
            <Button
              title={choosing || feedback || detail ? 'Quay lại' : 'Đóng kết quả'}
              variant="secondary"
              onPress={close}
              disabled={isBusy}
            />
            {error ? <Text accessibilityRole="alert">{error}</Text> : null}
          </View>
          {choosing ? (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
              <Text>Chọn người nhận và dịp cho ý tưởng này.</Text>
              {people.map((item) => (
                <Button
                  key={item.id}
                  title={(person?.id === item.id ? '✓ ' : '') + item.name}
                  variant="secondary"
                  onPress={() => {
                    setPerson(item);
                    setChoices([]);
                    setSelectedHistory(undefined);
                    setOccurrenceId(null);
                    setOccasion('');
                  }}
                />
              ))}
              {person?.nextOccasion ? (
                <Button
                  title={person.nextOccasion.label}
                  variant="secondary"
                  onPress={() => {
                    setOccasion(person.nextOccasion!.label);
                    setOccurrenceId(person.nextOccasion!.occurrenceId ?? null);
                  }}
                />
              ) : null}
              {person &&
                choices
                  .filter((c) =>
                    person.nextOccasion?.occurrenceId
                      ? c.occurrenceId !== person.nextOccasion.occurrenceId
                      : c.occasion !== person.nextOccasion?.label || c.occurrenceId !== null,
                  )
                  .map((c) => (
                    <Button
                      key={c.occurrenceId ?? c.occasion}
                      title={c.occasion}
                      variant="secondary"
                      onPress={() => {
                        setOccasion(c.occasion);
                        setOccurrenceId(c.occurrenceId);
                      }}
                    />
                  ))}
              <TextInput
                accessibilityLabel="Dịp lưu ý tưởng"
                placeholder="Dịp tặng quà"
                value={occasion}
                onChangeText={(text) => {
                  setOccasion(text);
                  setOccurrenceId(null);
                }}
              />
              {selectedHistory && isGiven(selectedHistory, choosing) ? (
                <Text>Đã tặng người nhận món này.</Text>
              ) : null}
              <Button
                title="Lưu vào người và dịp đã chọn"
                disabled={!person || !occasion.trim() || isBusy}
                onPress={() =>
                  void act(async () => {
                    if (!person) return;
                    const d = {
                      recipientId: person.id,
                      occasion: occasion.trim(),
                      occurrenceId,
                    };
                    await saveIdea(session, d, choosing);
                    setOverrides((v) => ({ ...v, [choosing.suggestionId]: d }));
                    setChoosing(undefined);
                  })
                }
              />
            </ScrollView>
          ) : feedback ? (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
              <Text>Đã ẩn {feedback.title}. Bạn có thể hoàn tác hoặc gửi phản hồi.</Text>
              <Button title="Hoàn tác" disabled={isBusy} onPress={close} />
              {(
                [
                  ['Quá đắt', 'TOO_EXPENSIVE'],
                  ['Đã tặng', 'ALREADY_GIVEN'],
                  ['Không hợp sở thích', 'NOT_MATCHING_INTERESTS'],
                  ['Không hợp dịp', 'NOT_MATCHING_OCCASION'],
                  ['Khác', 'OTHER'],
                  ['Bỏ qua lý do', undefined],
                ] as const
              ).map(([label, reason]) => (
                <Button
                  key={label}
                  title={label}
                  variant="secondary"
                  disabled={isBusy}
                  onPress={() =>
                    void act(async () => {
                      await sendFeedback(session, feedback.suggestionId, reason);
                      await rememberFeedback(session, feedback);
                      setSubmitted((ids) => [...(ids ?? []), feedback.suggestionId]);
                      setFeedback(undefined);
                    })
                  }
                />
              ))}
            </ScrollView>
          ) : detail ? (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
              <SourceProductCard product={detail} />
              <Text>
                Mã sản phẩm {detail.productId} · Phiên bản {detail.productVersion}
              </Text>
              {actions(detail)}
            </ScrollView>
          ) : !submitted ? (
            <Text>Đang tải kết quả…</Text>
          ) : items.every(
              (p) => submitted.includes(p.suggestionId) || hidden.includes(p.suggestionId),
            ) ? (
            <Text>Đã ẩn các gợi ý trong danh sách này.</Text>
          ) : (
            <ViewableProducts
              key={dest?.recipientId ?? 'unassigned'}
              items={items.filter(
                (p) => !hidden.includes(p.suggestionId) && !submitted.includes(p.suggestionId),
              )}
              record={async (p) => {
                if (dest) await seeCard(session, dest, p);
              }}
              render={(p, index) => (
                <View style={{ gap: 8 }}>
                  <SourceProductCard product={p} number={index + 1} />
                  {history && isGiven(history, p) ? (
                    <Text>Đã tặng người nhận món này.</Text>
                  ) : history?.seen.has(p.productId) ? (
                    <Text>Người nhận này đã có món trên trong lịch sử xem.</Text>
                  ) : null}
                  <Button title="Xem chi tiết" variant="secondary" onPress={() => setDetail(p)} />
                  {actions(p)}
                </View>
              )}
            />
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
