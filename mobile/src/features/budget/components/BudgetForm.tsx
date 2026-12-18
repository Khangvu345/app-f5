import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { TextField } from '@/components/ui/TextField';
import { colors, fonts, fontSize, spacing } from '@/theme';

interface Props {
  initialAmountX100?: string | null;
  initialThreshold?: number | null;
  isSaving?: boolean;
  onSubmit: (amountX100: string, alertThresholdPercent: number) => void;
  onCancel?: () => void;
}

function toDisplayAmount(value?: string | null): string {
  if (!value) return '';

  const amountX100 = BigInt(value);
  const whole = amountX100 / 100n;
  const fraction = amountX100 % 100n;
  return fraction === 0n ? String(whole) : `${whole},${String(fraction).padStart(2, '0')}`;
}

export function BudgetForm({
  initialAmountX100 = null,
  initialThreshold = 80,
  isSaving = false,
  onSubmit,
  onCancel,
}: Props) {
  const [amount, setAmount] = useState(toDisplayAmount(initialAmountX100));
  const [threshold, setThreshold] = useState(String(initialThreshold ?? 80));
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = () => {
    const enteredAmount = amount.trim();
    const normalizedThreshold = Number(threshold);

    const parts = /^(\d+|\d{1,3}(?:[. ]\d{3})+)(?:,(\d{1,2}))?$/.exec(enteredAmount);
    if (!parts) {
      setError('Vui lòng nhập ngân sách lớn hơn 0.');
      return;
    }

    const [, whole, fraction = ''] = parts;
    const amountX100 = BigInt(whole.replace(/[. ]/g, '')) * 100n + BigInt(fraction.padEnd(2, '0'));
    if (amountX100 <= 0n) {
      setError('Vui lòng nhập ngân sách lớn hơn 0.');
      return;
    }

    if (
      !Number.isInteger(normalizedThreshold) ||
      normalizedThreshold < 1 ||
      normalizedThreshold > 100
    ) {
      setError('Ngưỡng cảnh báo phải từ 1 đến 100%.');
      return;
    }

    setError(null);

    onSubmit(amountX100.toString(), normalizedThreshold);
  };

  return (
    <Card style={styles.card}>
      <Text style={styles.title}>
        {initialAmountX100 ? 'Chỉnh sửa ngân sách' : 'Thiết lập ngân sách'}
      </Text>

      <TextField
        label="Ngân sách (VNĐ)"
        value={amount}
        onChangeText={(value) => {
          setAmount(value);
          setError(null);
        }}
        placeholder="Ví dụ: 12000000"
        keyboardType="number-pad"
        editable={!isSaving}
        isRequired
      />

      <TextField
        label="Ngưỡng cảnh báo (%)"
        value={threshold}
        onChangeText={(value) => {
          setThreshold(value.replace(/\D/g, ''));
          setError(null);
        }}
        placeholder="80"
        keyboardType="number-pad"
        editable={!isSaving}
        hint="Khi chi tiêu đạt ngưỡng này, ứng dụng sẽ cảnh báo."
        isRequired
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.actions}>
        <Button
          title={initialAmountX100 ? 'Lưu thay đổi' : 'Tạo ngân sách'}
          onPress={handleSubmit}
          loading={isSaving}
          disabled={isSaving}
        />

        {onCancel ? (
          <Button title="Hủy" variant="secondary" onPress={onCancel} disabled={isSaving} />
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    gap: spacing.md,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: fontSize.lg,
    color: colors.text,
  },
  error: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.danger,
  },
  actions: {
    gap: spacing.sm,
  },
});
