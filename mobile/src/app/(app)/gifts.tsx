import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import { styles } from '@/components/gifts/gift-controls';
import { GiftDetail } from '@/components/gifts/GiftDetail';
import { GiftIdeaForm } from '@/components/gifts/GiftIdeaForm';
import { Button } from '@/components/ui/Button';
import { Header } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { loadGiftBook, STATUS_NAMES } from '@/services/storage/gifts';
import { useAuthStore } from '@/store/auth.store';
import type { LocalProfile } from '@/types/local-storage';

function GiftBook({ profile }: { profile: LocalProfile }) {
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
  if (error) {
    return (
      <>
        <Text style={styles.error}>{error}</Text>
        <Button
          title="Thử lại"
          onPress={() => void refresh().catch(() => setError('Không thể mở danh sách quà.'))}
        />
      </>
    );
  }
  if (!book) return <Text style={styles.muted}>Đang mở sổ quà…</Text>;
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
  return (
    <FlatList
      data={book.gifts}
      keyExtractor={(g) => g.id}
      contentContainerStyle={styles.form}
      ListHeaderComponent={
        <View style={styles.form}>
          <Button
            title="Thêm ý tưởng quà"
            onPress={() => {
              setSelected('');
              setEditing(true);
            }}
          />
        </View>
      }
      ListEmptyComponent={<Text style={styles.muted}>Bạn chưa lưu ý tưởng quà nào.</Text>}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => setSelected(item.id)}
          style={styles.row}
        >
          <Text style={styles.label}>{item.name}</Text>
          <Text style={styles.muted}>
            {item.recipient} · {STATUS_NAMES[item.status]}
            {item.givenOn ? ' · ' + item.givenOn : ''}
          </Text>
        </Pressable>
      )}
    />
  );
}
export default function GiftsScreen() {
  const profile = useAuthStore((s) => s.profile);
  return (
    <Screen isFlush edges={['left', 'right', 'bottom']}>
      <Header variant="bar" title="Sổ quà" />
      {profile ? (
        <GiftBook key={profile.dbName + '-' + profile.serverUserId} profile={profile} />
      ) : null}
    </Screen>
  );
}
