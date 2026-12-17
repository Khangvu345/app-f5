import { useRef, useState } from 'react';
import { Alert, StyleSheet } from 'react-native';

import type { Duplicate } from '@/services/storage/gifts';
import { colors, fontSize, spacing } from '@/theme';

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
export const styles = StyleSheet.create({
  form: { gap: spacing.sm, paddingBottom: spacing.lg },
  heading: { fontSize: fontSize.lg, fontWeight: '700', color: colors.text },
  label: { fontSize: fontSize.md, fontWeight: '600', color: colors.text },
  muted: { fontSize: fontSize.md, color: colors.textMuted },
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
