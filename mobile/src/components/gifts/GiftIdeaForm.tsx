import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import {
  createGiftRecipient,
  createIdea,
  displayAmount,
  editIdea,
  findDuplicateGifts,
} from '@/services/storage/gifts';
import type { Choice, Gift, Idea, Occasion } from '@/services/storage/gifts';
import type { LocalProfile } from '@/types/local-storage';

import { confirmDuplicates, styles, useGiftAction } from './gift-controls';

interface Props {
  profile: LocalProfile;
  gift?: Gift;
  recipients: Choice[];
  occasions: Occasion[];
  refresh: () => Promise<void>;
  done: () => void;
}
export function GiftIdeaForm({ profile, gift, recipients, occasions, refresh, done }: Props) {
  const [draft, setDraft] = useState<Idea>({
    name: gift?.name ?? '',
    recipientId: gift?.recipientId ?? (recipients.length === 1 ? recipients[0].id : ''),
    occurrenceId: gift?.occurrenceId ?? null,
    category: gift?.category ?? '',
    estimated: gift?.estimatedX100 ? displayAmount(gift.estimatedX100) : '',
    url: gift?.url ?? '',
    note: gift?.note ?? '',
  });
  const [person, setPerson] = useState('');
  const [isAddingPerson, setShowPerson] = useState(false);
  const [limit, setLimit] = useState('');
  const [key] = useState(randomUUID);
  const personKey = useRef('');
  const { perform, isBusy, error } = useGiftAction();
  function field(k: keyof Idea, v: string | null) {
    setDraft((prev) => ({ ...prev, [k]: v }));
  }
  async function save() {
    const idea = {
      ...draft,
      recipientId: draft.recipientId || (recipients.length === 1 ? recipients[0].id : ''),
    };
    if (profile.serverUserId) {
      const matches = await findDuplicateGifts(
        profile,
        idea.recipientId,
        idea.name,
        idea.category,
        gift?.id,
      );
      if (!(await confirmDuplicates(matches))) return;
    }
    if (gift) await editIdea(profile, gift.id, idea);
    else if ((await createIdea(profile, key, idea)) === 'limit-reached') {
      setLimit('Bạn đã dùng hết 5 lượt tạo ý tưởng quà.');
      return;
    }
    await refresh();
    done();
  }
  async function addPerson() {
    if (!personKey.current) personKey.current = randomUUID();
    if ((await createGiftRecipient(profile, personKey.current, person)) === 'limit-reached') {
      setLimit('Bạn đã dùng hết 2 lượt tạo người nhận.');
      return;
    }
    await refresh();
    setDraft((prev) => ({ ...prev, recipientId: '', occurrenceId: null }));
    setShowPerson(false);
    setPerson('');
    personKey.current = '';
  }
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
      <Text style={styles.heading}>{gift ? 'Sửa ý tưởng' : 'Ý tưởng mới'}</Text>
      <TextField
        label="Tên quà"
        value={draft.name}
        maxLength={200}
        onChangeText={(v) => field('name', v)}
      />
      <Text style={styles.label}>Người nhận</Text>
      {recipients.map((p) => (
        <Button
          key={p.id}
          title={p.name}
          variant={
            p.id === (draft.recipientId || (recipients.length === 1 ? recipients[0].id : undefined))
              ? 'primary'
              : 'secondary'
          }
          onPress={() => setDraft((prev) => ({ ...prev, recipientId: p.id, occurrenceId: null }))}
        />
      ))}
      <Button title="Thêm người nhận" variant="secondary" onPress={() => setShowPerson(true)} />
      {isAddingPerson || recipients.length === 0 ? (
        <View style={styles.form}>
          <TextField label="Tên người nhận mới" value={person} onChangeText={setPerson} />
          <Button
            title="Lưu người nhận"
            disabled={isBusy || !person.trim()}
            onPress={() => perform(addPerson)}
          />
        </View>
      ) : null}
      <Text style={styles.label}>Dịp tặng</Text>
      <Button
        title="Không gắn dịp"
        variant={draft.occurrenceId === null ? 'primary' : 'secondary'}
        onPress={() => field('occurrenceId', null)}
      />
      {occasions
        .filter(
          (o) =>
            o.recipientId ===
            (draft.recipientId || (recipients.length === 1 ? recipients[0].id : undefined)),
        )
        .map((o) => (
          <Button
            key={o.id}
            title={o.name}
            variant={o.id === draft.occurrenceId ? 'primary' : 'secondary'}
            onPress={() => field('occurrenceId', o.id)}
          />
        ))}
      <TextField
        label="Danh mục"
        value={draft.category}
        maxLength={80}
        onChangeText={(v) => field('category', v)}
      />
      <TextField
        label="Giá dự kiến (VND)"
        keyboardType="decimal-pad"
        value={draft.estimated}
        onChangeText={(v) => field('estimated', v)}
      />
      <TextField
        label="Liên kết sản phẩm"
        autoCapitalize="none"
        keyboardType="url"
        value={draft.url}
        onChangeText={(v) => field('url', v)}
      />
      <TextField label="Ghi chú" value={draft.note} onChangeText={(v) => field('note', v)} />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {limit ? (
        <>
          <Text style={styles.error}>{limit}</Text>
          <Button title="Đăng nhập để tiếp tục" onPress={() => router.push('/(auth)/login')} />
        </>
      ) : null}
      <Button title="Lưu ý tưởng" loading={isBusy} onPress={() => perform(save)} />
      <Button title="Quay lại" disabled={isBusy} variant="secondary" onPress={done} />
    </ScrollView>
  );
}
