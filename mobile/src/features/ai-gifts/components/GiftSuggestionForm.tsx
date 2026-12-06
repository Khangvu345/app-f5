import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SelectField } from '@/components/ui/SelectField';
import type { SelectOption } from '@/components/ui/SelectField';
import { TextField } from '@/components/ui/TextField';
import { colors, spacing } from '@/theme';

import type { GiftOccasion, GiftSuggestionFormValues } from '../types/ai-gifts.types';

const OCCASION_OPTIONS: SelectOption<GiftOccasion>[] = [
  { value: 'BIRTHDAY', label: 'Sinh nhật' },
  { value: 'ANNIVERSARY', label: 'Kỷ niệm' },
  { value: 'GRADUATION', label: 'Tốt nghiệp' },
  { value: 'HOLIDAY', label: 'Dịp lễ' },
  { value: 'OTHER', label: 'Dịp đặc biệt khác' },
];

interface Props {
  values: GiftSuggestionFormValues;
  recipients: SelectOption<string>[];
  isLoading?: boolean;
  onChange: (values: GiftSuggestionFormValues) => void;
  onSubmit: () => void;
}

export function GiftSuggestionForm({
  values,
  recipients,
  isLoading = false,
  onChange,
  onSubmit,
}: Props) {
  const update = (partial: Partial<GiftSuggestionFormValues>) => {
    onChange({ ...values, ...partial });
  };

  const budgetText = values.budgetVnd === null ? '' : String(values.budgetVnd);

  return (
    <Card style={styles.card}>
      <View style={styles.fields}>
        <SelectField
          label="Người nhận"
          value={values.recipientId || null}
          options={recipients}
          onChange={(recipientId) => update({ recipientId })}
          placeholder="Chọn người nhận"
          isRequired
        />

        <SelectField
          label="Dịp tặng"
          value={values.occasion}
          options={OCCASION_OPTIONS}
          onChange={(occasion) => update({ occasion })}
          isRequired
        />

        <TextField
          label="Sở thích"
          value={values.interests}
          onChangeText={(interests) => update({ interests })}
          placeholder="Ví dụ: âm nhạc, công nghệ, đọc sách..."
          multiline
          hint="Nhập những sở thích của người nhận để gợi ý phù hợp hơn."
        />

        <TextField
          label="Ngân sách (VNĐ)"
          value={budgetText}
          onChangeText={(text) => {
            const numericText = text.replace(/[^0-9]/g, '');
            update({
              budgetVnd: numericText ? Number(numericText) : null,
            });
          }}
          placeholder="Ví dụ: 500000"
          keyboardType="numeric"
          hint="Để trống nếu không giới hạn ngân sách."
        />

        <Button
          title="Gợi ý quà"
          icon="sparkles"
          onPress={onSubmit}
          loading={isLoading}
          disabled={!values.recipientId || isLoading}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    backgroundColor: colors.surface,
  },
  fields: {
    gap: spacing.md,
  },
});
