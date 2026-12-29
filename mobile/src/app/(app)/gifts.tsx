import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import { formatEstimate, searchKey, styles } from '@/components/gifts/gift-controls';
import { GiftDetail } from '@/components/gifts/GiftDetail';
import { GiftIdeaForm } from '@/components/gifts/GiftIdeaForm';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Header } from '@/components/ui/Header';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { displayAmount, loadGiftBook, STATUS_NAMES } from '@/services/storage/gifts';
import { useAuthStore } from '@/store/auth.store';
import { colors } from '@/theme';
import type { LocalProfile } from '@/types/local-storage';

function GiftBook({ profile }: { profile: LocalProfile }) {
  const [query, setQuery] = useState('');
  const [book, setBook] = useState<Awaited<ReturnType<typeof loadGiftBook>> | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [isEditing, setEditing] = useState(false);
  const refresh = useCallback(async () => {
    setBook(await loadGiftBook(profile));
    setError('');
  }, [profile]);
  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      void loadGiftBook(profile)
        .then((data) => {
          if (isActive) {
            setBook(data);
            setError('');
          }
        })
        .catch(() => {
          if (isActive) setError('Không thể mở danh sách quà.');
        });
      return () => {
        isActive = false;
      };
    }, [profile]),
  );
  const gift = book?.gifts.find((g) => g.id === selected);
  const header = <Header variant="bar" title="Sổ quà" />;
  if (error) {
    return (
      <>
        {header}
        <View style={styles.form}>
          <Text style={styles.error}>{error}</Text>
          <Button
            title="Thử lại"
            onPress={() => void refresh().catch(() => setError('Không thể mở danh sách quà.'))}
          />
        </View>
      </>
    );
  }
  if (!book) {
    return (
      <>
        {header}
        <View style={styles.form}>
          <Text style={styles.muted}>Đang mở sổ quà…</Text>
        </View>
      </>
    );
  }
  if (isEditing) {
    return (
      <GiftIdeaForm
        profile={profile}
        gift={gift}
        recipients={book.recipients}
        occasions={book.occasions}
        refresh={refresh}
        done={() => setEditing(false)}
      />
    );
  }
  if (gift) {
    return (
      <GiftDetail
        key={gift.id}
        occasions={book.occasions}
        profile={profile}
        gift={gift}
        refresh={refresh}
        edit={() => setEditing(true)}
        back={() => setSelected('')}
      />
    );
  }
  const term = searchKey(query);
  const visible = book.gifts.filter(
    (g) =>
      !term ||
      searchKey(
        [g.name, g.recipient, g.occasion, g.category, STATUS_NAMES[g.status]].join(' '),
      ).includes(term),
  );
  return (
    <>
      {header}
      <FlatList
        data={visible}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(g) => g.id}
        contentContainerStyle={styles.form}
        ListHeaderComponent={
          <View style={styles.group}>
            <Button
              title="Thêm ý tưởng quà"
              onPress={() => {
                setSelected('');
                setEditing(true);
              }}
            />
            {book.gifts.length ? (
              <TextField
                label="Tìm trong sổ quà"
                placeholder="Tên quà, người nhận, dịp tặng…"
                value={query}
                onChangeText={setQuery}
                returnKeyType="search"
                clearButtonMode="while-editing"
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <Card style={styles.card}>
            <Text style={styles.muted}>
              {book.gifts.length
                ? 'Không tìm thấy món quà phù hợp.'
                : 'Bạn chưa lưu ý tưởng quà nào.'}
            </Text>
            {book.gifts.length ? (
              <Button title="Xóa tìm kiếm" variant="secondary" onPress={() => setQuery('')} />
            ) : null}
          </Card>
        }
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" onPress={() => setSelected(item.id)}>
            <Card style={styles.card}>
              <View style={styles.line}>
                <View style={styles.icon}>
                  <Icon name="gift-outline" color={colors.primary} />
                </View>
                <View style={styles.info}>
                  <Text style={styles.label}>{item.name}</Text>
                  <Text style={styles.muted}>
                    {[item.recipient, item.occasion, item.givenOn].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Icon name="chevron-forward" color={colors.textMuted} />
              </View>
              <View style={styles.summary}>
                <Badge
                  label={STATUS_NAMES[item.status]}
                  tone={
                    item.status === 'CONSIDERING'
                      ? 'warning'
                      : item.status !== 'IDEA' && item.status !== 'SELECTED'
                        ? 'neutral'
                        : 'primary'
                  }
                />
                {item.estimatedX100 !== null ? (
                  <Text style={styles.label}>
                    ~{formatEstimate(displayAmount(item.estimatedX100))}đ
                  </Text>
                ) : null}
              </View>
            </Card>
          </Pressable>
        )}
      />
    </>
  );
}
export default function GiftsScreen() {
  const profile = useAuthStore((s) => s.profile);
  return (
    <Screen isFlush edges={['left', 'right', 'bottom']}>
      {profile ? (
        <GiftBook key={profile.dbName + '-' + profile.serverUserId} profile={profile} />
      ) : null}
    </Screen>
  );
}
