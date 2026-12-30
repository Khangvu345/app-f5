import { useState } from 'react';
import { ScrollView, Text } from 'react-native';

import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { adminApi } from '@/services/api/admin.api';
import type { AccountRequest } from '@/types/account';
import type { AiConfig, AiPrice } from '@/types/admin';
import { toApiError } from '@/utils/api-error';

import { adminStyles } from '../shared/AdminScreen';
import { parseRate } from '../shared/ai-cost';

interface Props {
  model: string;
  current?: AiPrice;
  session: AccountRequest;
  onClose: () => void;
  onSave: (config: AiConfig) => void;
}

export function PriceForm({
  model,
  current,
  session,
  onClose,
  onSave,
}: Props) {
  const [input, setInput] = useState(
    String(current?.inputUsdPerMillion ?? ''),
  );
  const [output, setOutput] = useState(
    String(current?.outputUsdPerMillion ?? ''),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    const inputUsdPerMillion = parseRate(input);
    const outputUsdPerMillion = parseRate(output);
    if (inputUsdPerMillion === null || outputUsdPerMillion === null) {
      setError(
        'Nhập giá từ 0 đến 999999,9999 với tối đa 4 chữ số thập phân.',
      );
      return;
    }
    setError('');
    setIsSaving(true);
    try {
      const next = await adminApi.updateConfig(session, {
        model,
        inputUsdPerMillion,
        outputUsdPerMillion,
      });
      onSave(next);
    } catch (reason) {
      setError(toApiError(reason).message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BottomSheet
      isVisible
      animationType="fade"
      title="Cấu hình chi phí"
      onClose={isSaving ? () => undefined : onClose}
    >
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        style={{ flexShrink: 1 }}
        contentContainerStyle={adminStyles.stack}
      >
        <Text style={adminStyles.text}>{model}</Text>
        <TextField
          label="Đầu vào (USD/1 triệu token)"
          value={input}
          onChangeText={setInput}
          keyboardType="decimal-pad"
          placeholder="Giá đầu vào"
          editable={!isSaving}
        />
        <TextField
          label="Đầu ra (USD/1 triệu token)"
          value={output}
          onChangeText={setOutput}
          keyboardType="decimal-pad"
          placeholder="Giá đầu ra"
          editable={!isSaving}
        />
        <Text style={adminStyles.muted}>
          Giá mới áp dụng cho yêu cầu gửi sau khi lưu. Giá 0 nghĩa là miễn
          phí.
        </Text>
        {error ? (
          <Text
            accessibilityRole="alert"
            style={adminStyles.error}
          >
            {error}
          </Text>
        ) : null}
        <Button
          title="Lưu đơn giá"
          onPress={() => void save()}
          loading={isSaving}
        />
        <Button
          title="Hủy"
          variant="secondary"
          onPress={onClose}
          disabled={isSaving}
        />
      </ScrollView>
    </BottomSheet>
  );
}
