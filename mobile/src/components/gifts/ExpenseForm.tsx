import { randomUUID } from 'expo-crypto';
import { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Header } from '@/components/ui/Header';
import { TextField } from '@/components/ui/TextField';
import {
  displayAmount,
  EXPENSE_NAMES,
  saveExpense,
  updateGiftStatus,
} from '@/services/storage/gifts';
import type { Expense, ExpenseInput, Gift, Occasion } from '@/services/storage/gifts';
import type { LocalProfile } from '@/types/local-storage';

import { styles, today, useGiftAction } from './gift-controls';

interface Props {
  profile: LocalProfile;
  gift: Gift;
  occasions: Occasion[];
  expense?: Expense;
  purchase: boolean;
  onSave: () => Promise<void>;
  cancel: () => void;
}
export function ExpenseForm({
  profile,
  gift,
  occasions,
  expense,
  purchase,
  onSave,
  cancel,
}: Props) {
  const [key] = useState(randomUUID);
  const [draft, setDraft] = useState<ExpenseInput>({
    occurrenceId: gift.occurrenceId ?? expense?.occurrenceId ?? null,
    amount: expense ? displayAmount(expense.amountX100) : '',
    currency: expense?.currency ?? 'VND',
    date: expense?.date ?? today(),
    type: expense?.type ?? 'GIFT',
    description: expense?.description ?? '',
    isCounted: expense ? !!expense.counted : true,
  });
  const { perform, isBusy, error } = useGiftAction();
  const field = <K extends keyof ExpenseInput>(k: K, v: ExpenseInput[K]) =>
    setDraft((p) => ({ ...p, [k]: v }));
  async function save() {
    if (purchase) {
      await updateGiftStatus(
        profile,
        gift.id,
        'PURCHASED',
        draft.date,
        draft.amount.trim() ? { key, expense: draft } : undefined,
      );
    } else await saveExpense(profile, gift.id, key, draft, expense?.id);
    await onSave();
  }
  return (
    <>
      <Header
        variant="bar"
        title="Khoản chi"
        onLeftPress={() => {
          if (!isBusy) cancel();
        }}
      />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
        <Text style={styles.heading}>
          {purchase ? 'Ghi nhận mua quà' : expense ? 'Sửa khoản chi' : 'Thêm khoản chi'}
        </Text>
        <TextField
          label={purchase ? 'Ngày mua (YYYY-MM-DD)' : 'Ngày chi (YYYY-MM-DD)'}
          value={draft.date}
          onChangeText={(v) => field('date', v)}
        />
        <TextField
          label={purchase ? 'Thực chi (có thể bỏ trống)' : 'Số tiền thực chi'}
          keyboardType="decimal-pad"
          value={draft.amount}
          onChangeText={(v) => field('amount', v)}
        />
        <TextField
          label="Mã tiền tệ"
          value={draft.currency}
          maxLength={3}
          autoCapitalize="characters"
          onChangeText={(v) => field('currency', v)}
        />
        {gift.occurrenceId ? (
          <Text style={styles.muted}>Dịp · {gift.occasion}</Text>
        ) : occasions.length ? (
          <>
            <Text style={styles.label}>Dịp của khoản chi</Text>
            <Button
              title="Không gắn dịp"
              variant={!draft.occurrenceId ? 'primary' : 'secondary'}
              onPress={() => field('occurrenceId', null)}
            />
            {occasions.map((o) => (
              <Button
                key={o.id}
                title={o.name}
                variant={draft.occurrenceId === o.id ? 'primary' : 'secondary'}
                onPress={() => field('occurrenceId', o.id)}
              />
            ))}
          </>
        ) : null}
        {!purchase ? (
          <>
            <Text style={styles.label}>Loại khoản chi</Text>
            {(Object.keys(EXPENSE_NAMES) as (keyof typeof EXPENSE_NAMES)[]).map((t) => (
              <Button
                key={t}
                title={EXPENSE_NAMES[t]}
                variant={t === draft.type ? 'primary' : 'secondary'}
                onPress={() => field('type', t)}
              />
            ))}
          </>
        ) : null}
        <TextField
          label="Mô tả"
          value={draft.description}
          maxLength={200}
          onChangeText={(v) => field('description', v)}
        />
        <View style={styles.line}>
          <Text style={styles.label}>Tính vào tổng chi</Text>
          <Switch
            accessibilityLabel="Tính vào tổng chi"
            value={draft.isCounted}
            onValueChange={(v) => field('isCounted', v)}
          />
        </View>
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
        <Button
          title={purchase ? 'Xác nhận đã mua' : 'Lưu khoản chi'}
          loading={isBusy}
          onPress={() => perform(save)}
        />
        <Button title="Quay lại" variant="secondary" disabled={isBusy} onPress={cancel} />
      </ScrollView>
    </>
  );
}
