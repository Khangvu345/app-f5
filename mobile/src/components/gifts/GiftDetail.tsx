import { useEffect, useState } from 'react';
import { FlatList, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Header } from '@/components/ui/Header';
import { TextField } from '@/components/ui/TextField';
import {
  archiveExpense,
  archiveGift,
  displayAmount,
  EXPENSE_NAMES,
  findDuplicateGifts,
  loadExpenses,
  NEXT_STATUS,
  STATUS_NAMES,
  updateGiftStatus,
} from '@/services/storage/gifts';
import type { Expense, Gift, GiftStatus, Occasion } from '@/services/storage/gifts';
import type { LocalProfile } from '@/types/local-storage';

import { ExpenseForm } from './ExpenseForm';
import { confirmAction, confirmDuplicates, styles, today, useGiftAction } from './gift-controls';

interface Props {
  profile: LocalProfile;
  gift: Gift;
  occasions: Occasion[];
  edit: () => void;
  refresh: () => Promise<void>;
  back: () => void;
}
export function GiftDetail({ profile, gift, occasions, edit, refresh, back }: Props) {
  const [ledger, setLedger] = useState<Awaited<ReturnType<typeof loadExpenses>> | null>(null);
  const [loadError, setLoadError] = useState('');
  const [entry, setEntry] = useState<'purchase' | 'expense' | Expense | null>(null);
  const [givenDate, setGivenDate] = useState(today);
  const { perform, isBusy, error } = useGiftAction();
  useEffect(() => {
    let isActive = true;
    if (profile.serverUserId) {
      void loadExpenses(profile, gift.id)
        .then((data) => {
          if (isActive) {
            setLedger(data);
            setLoadError('');
          }
        })
        .catch(() => {
          if (isActive) setLoadError('Không thể đọc khoản chi.');
        });
    }
    return () => {
      isActive = false;
    };
  }, [profile, gift]);
  async function reload() {
    await refresh();
    if (profile.serverUserId) {
      setLedger(await loadExpenses(profile, gift.id));
      setLoadError('');
    }
  }
  async function change(next: GiftStatus) {
    if (next === 'PURCHASED') {
      // Đọc lại khoản chi trước khi mở form để không điền nhầm giá dự kiến lên giá đã lưu.
      setLedger(await loadExpenses(profile, gift.id));
      setLoadError('');
      setEntry('purchase');
      return;
    }
    if (next === 'GIVEN') {
      const matches = await findDuplicateGifts(
        profile,
        gift.recipientId,
        gift.name,
        gift.category,
        gift.id,
      );
      if (!(await confirmDuplicates(matches))) return;
    }
    if (
      (next === 'CANCELLED' || next === 'RETURNED') &&
      !(await confirmAction(
        'Đổi trạng thái quà',
        STATUS_NAMES[next] + ' · ' + gift.name,
        'Xác nhận',
      ))
    ) {
      return;
    }
    await updateGiftStatus(profile, gift.id, next, givenDate);
    await reload();
  }
  async function remove() {
    if (!(await confirmAction('Xóa món quà?', gift.name, 'Xóa quà'))) return;
    await archiveGift(profile, gift.id);
    await refresh();
    back();
  }
  if (entry) {
    return (
      <ExpenseForm
        profile={profile}
        gift={gift}
        occasions={occasions.filter((o) => o.recipientId === gift.recipientId)}
        purchase={entry === 'purchase'}
        recorded={ledger?.expenses}
        expense={typeof entry === 'object' ? entry : undefined}
        onSave={async () => {
          await reload();
          setEntry(null);
        }}
        cancel={() => setEntry(null)}
      />
    );
  }
  return (
    <>
      <Header
        variant="bar"
        title="Chi tiết quà"
        onLeftPress={() => {
          if (!isBusy) back();
        }}
      />
      <FlatList
        keyboardShouldPersistTaps="handled"
        data={ledger?.expenses ?? []}
        contentContainerStyle={styles.form}
        keyExtractor={(e) => e.id}
        ListHeaderComponent={
          <View style={styles.group}>
            <Card style={styles.card}>
              <Text style={styles.heading}>{gift.name}</Text>
              <Text style={styles.label}>
                {gift.recipient} · {STATUS_NAMES[gift.status]}
              </Text>
              {[gift.occasion, gift.category, gift.url, gift.note].filter(Boolean).map((v, i) => (
                <Text key={i} style={styles.muted}>
                  {v}
                </Text>
              ))}
              {gift.estimatedX100 !== null ? (
                <Text style={styles.muted}>
                  Giá dự kiến · {displayAmount(gift.estimatedX100)} VND
                </Text>
              ) : null}
              {gift.purchasedOn ? (
                <Text style={styles.muted}>Ngày mua · {gift.purchasedOn}</Text>
              ) : null}
              {gift.givenOn ? <Text style={styles.muted}>Ngày tặng · {gift.givenOn}</Text> : null}
            </Card>
            <Button title="Sửa ý tưởng" variant="secondary" onPress={edit} disabled={isBusy} />
            <Button
              title="Xóa quà"
              variant="secondary"
              onPress={() => perform(remove)}
              disabled={isBusy}
            />
            {profile.serverUserId ? (
              <>
                <Text style={styles.heading}>Theo dõi quà</Text>
                {gift.status === 'PURCHASED' ? (
                  <TextField
                    label="Ngày tặng (YYYY-MM-DD)"
                    value={givenDate}
                    onChangeText={setGivenDate}
                  />
                ) : null}
                {NEXT_STATUS[gift.status].map((s) => (
                  <Button
                    key={s}
                    title={'Chuyển sang ' + STATUS_NAMES[s].toLowerCase()}
                    variant="secondary"
                    disabled={isBusy}
                    onPress={() => perform(() => change(s))}
                  />
                ))}
                <Text style={styles.heading}>Thực chi</Text>
                {ledger?.totals.length === 0 ? (
                  <Text style={styles.muted}>Chưa có khoản tính vào tổng.</Text>
                ) : null}
                {ledger?.totals.map((t) => (
                  <Text style={styles.label} key={t.currency}>
                    {displayAmount(t.amountX100)} {t.currency}
                  </Text>
                ))}
                <Button
                  title="Thêm khoản chi"
                  disabled={isBusy}
                  onPress={() => setEntry('expense')}
                />
              </>
            ) : null}
            {loadError || error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {error || loadError}
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text style={styles.label}>
              {displayAmount(item.amountX100)} {item.currency} · {EXPENSE_NAMES[item.type]}
            </Text>
            <Text style={styles.muted}>
              {item.date}
              {item.description ? ' · ' + item.description : ''}
              {item.counted ? '' : ' · Loại khỏi tổng'}
            </Text>
            <Button
              title="Sửa khoản chi"
              variant="secondary"
              disabled={isBusy}
              onPress={() => setEntry(item)}
            />
            <Button
              title="Xóa khoản chi"
              variant="secondary"
              disabled={isBusy}
              onPress={() =>
                perform(async () => {
                  if (
                    await confirmAction(
                      'Xóa khoản chi?',
                      displayAmount(item.amountX100) + ' ' + item.currency,
                      'Xóa',
                    )
                  ) {
                    await archiveExpense(profile, gift.id, item.id);
                    await reload();
                  }
                })
              }
            />
          </View>
        )}
      />
    </>
  );
}
