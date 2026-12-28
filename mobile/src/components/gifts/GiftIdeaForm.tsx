import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Header } from '@/components/ui/Header';
import { TextField } from '@/components/ui/TextField';
import { createIdea, displayAmount, editIdea, findDuplicateGifts } from '@/services/storage/gifts';
import type { Choice, Gift, Idea, Occasion } from '@/services/storage/gifts';
import type { LocalProfile } from '@/types/local-storage';

import {
  formatEstimate,
  ungroupEstimate,
  confirmDuplicates,
  styles,
  useGiftAction,
} from './gift-controls';
import { GiftPicker } from './GiftPicker';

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
    estimated: gift?.estimatedX100 ? formatEstimate(displayAmount(gift.estimatedX100)) : '',
    url: gift?.url ?? '',
    note: gift?.note ?? '',
  });
  const [limit, setLimit] = useState('');
  const [key] = useState(randomUUID);
  const { perform, isBusy, error } = useGiftAction();
  function field(k: keyof Idea, v: string | null) {
    setDraft((prev) => ({ ...prev, [k]: v }));
  }
  async function save() {
    const idea = {
      ...draft,
      estimated: ungroupEstimate(draft.estimated),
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
  const recipientId = draft.recipientId || (recipients.length === 1 ? recipients[0].id : '');
  return (
    <>
      <Header
        variant="bar"
        title={gift ? 'Sửa ý tưởng quà' : 'Thêm ý tưởng quà'}
        leftLabel="Hủy"
        onLeftPress={() => {
          if (!isBusy) done();
        }}
        rightLabel="Lưu"
        isRightDisabled={isBusy}
        onRightPress={() => perform(save)}
      />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
        <GiftPicker
          label="Người nhận"
          choices={recipients}
          value={recipientId}
          onSelect={(id) =>
            setDraft((prev) => ({
              ...prev,
              recipientId: id,
              occurrenceId: id === recipientId ? prev.occurrenceId : null,
            }))
          }
          onAddRecipient={() => router.push('/recipients/new')}
        />
        <GiftPicker
          label="Dịp tặng"
          choices={[
            { id: '', name: 'Không gắn với dịp nào' },
            ...occasions.filter((o) => o.recipientId === recipientId),
          ]}
          value={draft.occurrenceId ?? ''}
          onSelect={(id) => field('occurrenceId', id || null)}
        />
        <TextField
          label="Tên món quà"
          isRequired
          value={draft.name}
          maxLength={200}
          onChangeText={(v) => field('name', v)}
          placeholder="Ví dụ: Bộ ấm trà gốm men lam"
        />
        <TextField
          label="Nhóm quà"
          optionalText="(không bắt buộc)"
          placeholder="Ví dụ: Đồ gia dụng"
          value={draft.category}
          maxLength={80}
          onChangeText={(v) => field('category', v)}
        />
        <TextField
          label="Giá ước tính (đ)"
          optionalText="(không bắt buộc)"
          placeholder="750.000"
          onFocus={() => field('estimated', ungroupEstimate(draft.estimated))}
          onBlur={() => field('estimated', formatEstimate(draft.estimated))}
          hint="Giá này chỉ là ước tính, chưa tính vào chi tiêu."
          keyboardType="decimal-pad"
          value={draft.estimated}
          onChangeText={(v) => field('estimated', v)}
        />
        <TextField
          label="Liên kết sản phẩm"
          optionalText="(không bắt buộc)"
          placeholder="https://"
          autoCapitalize="none"
          keyboardType="url"
          value={draft.url}
          onChangeText={(v) => field('url', v)}
        />
        <TextField
          label="Ghi chú"
          optionalText="(không bắt buộc)"
          placeholder="Nơi mua, lý do chọn…"
          multiline
          value={draft.note}
          onChangeText={(v) => field('note', v)}
        />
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
      </ScrollView>
    </>
  );
}
