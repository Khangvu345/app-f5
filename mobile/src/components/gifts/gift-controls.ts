import { useRef, useState } from 'react';
import { Alert, StyleSheet } from 'react-native';

import type { Duplicate, Expense } from '@/services/storage/gifts';
import { colors, fonts, fontSize, spacing, radius } from '@/theme';

export function useGiftAction() {
  const lock = useRef(false);
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function perform(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    void action()
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Không thể lưu dữ liệu.'),
      )
      .finally(() => {
        lock.current = false;
        setBusy(false);
      });
  }
  return { perform, isBusy, error };
}
export function confirmAction(title: string, message: string, action: string): Promise<boolean> {
  return new Promise((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: 'Hủy', style: 'cancel', onPress: () => resolve(false) },
        { text: action, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
}
export function confirmDuplicates(matches: Duplicate[]) {
  if (!matches.length) return Promise.resolve(true);
  return confirmAction(
    'Đã từng tặng món này',
    matches.map((m) => m.name + ' · ' + (m.givenOn ?? 'Chưa ghi ngày tặng')).join('\n'),
    'Tiếp tục',
  );
}
export function today() {
  const date = new Date();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}
// Giữ nguyên chuỗi số để tránh làm tròn giá trị vượt giới hạn số nguyên an toàn.
export function ungroupEstimate(text: string) {
  return /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(text.trim())
    ? text.trim().replaceAll('.', '')
    : text;
}

export function formatEstimate(text: string) {
  const value = ungroupEstimate(text);
  return /^\d+(?:,\d{1,2})?$/.test(value) ? value.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : text;
}

/** Tổng tiền quà đã ghi, ưu tiên VND; null khi quà chưa có khoản tiền quà nào. */
export function savedGiftPrice(expenses: readonly Expense[]) {
  const paid = expenses.filter((item) => item.type === 'GIFT');
  if (!paid.length) return null;
  const currency = paid.some((item) => item.currency === 'VND') ? 'VND' : paid[0].currency;
  const total = paid
    .filter((item) => item.currency === currency)
    .reduce((sum, item) => sum + BigInt(item.amountX100), BigInt(0));
  return { currency, amountX100: total.toString() };
}

export function searchKey(text: string) {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export const styles = StyleSheet.create({
  form: { gap: spacing.md, padding: spacing.screen, paddingBottom: spacing.lg },
  group: { gap: spacing.md },
  card: { padding: spacing.md, gap: spacing.md },
  info: { flex: 1, gap: spacing.xs },
  icon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summary: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  field: {
    minHeight: 48,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: spacing.sm,
  },
  caption: { fontFamily: fonts.semiBold, fontSize: fontSize.sm, color: colors.text },
  required: { color: colors.danger },
  option: { paddingVertical: spacing.sm, minHeight: 48 },

  heading: { fontSize: fontSize.lg, fontFamily: fonts.bold, color: colors.text },
  label: { fontSize: fontSize.md, fontFamily: fonts.semiBold, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: fontSize.sm, color: colors.textMuted },
  error: { color: colors.danger },
  row: {
    paddingVertical: spacing.sm,
    gap: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
});
