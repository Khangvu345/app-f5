import { useState } from 'react';
import { ScrollView, Text } from 'react-native';

import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { adminApi } from '@/services/api/admin.api';
import type { AccountRequest } from '@/types/account';
import type { PlanLimit } from '@/types/admin';
import { toApiError } from '@/utils/api-error';

import { adminStyles } from '../shared/AdminScreen';

interface FormProps {
  isVisible: boolean;
  initialRequests?: number | null;
  initialSuggestions?: number | null;
  session: AccountRequest;
  onClose: () => void;
  onSave: (limits: PlanLimit[]) => void;
}

export function PremiumLimitForm({
  isVisible,
  initialRequests,
  initialSuggestions,
  session,
  onClose,
  onSave,
}: FormProps) {
  const [requests, setRequests] = useState(String(initialRequests ?? ''));
  const [suggestions, setSuggestions] = useState(
    String(initialSuggestions ?? ''),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    const requestsPerDay = requests.trim() ? Number(requests) : null;
    const suggestionsPerRequest = suggestions.trim()
      ? Number(suggestions)
      : null;
    if (
      requestsPerDay !== null &&
      (!/^\d+$/.test(requests.trim()) ||
        !Number.isSafeInteger(requestsPerDay) ||
        requestsPerDay < 1 ||
        requestsPerDay > 2_147_483_647)
    ) {
      return setError('Nhập số lượt từ 1 đến 2.147.483.647 hoặc để trống.');
    }
    if (
      suggestionsPerRequest !== null &&
      (!/^\d+$/.test(suggestions.trim()) ||
        suggestionsPerRequest < 1 ||
        suggestionsPerRequest > 10)
    ) {
      return setError('Số món mỗi lượt phải từ 1 đến 10 hoặc để trống.');
    }

    setError('');
    setIsSaving(true);
    try {
      onSave(
        await adminApi.updateLimits(session, [
          { limitKey: 'ai_requests_per_day', limitValue: requestsPerDay },
          {
            limitKey: 'ai_suggestions_per_request',
            limitValue: suggestionsPerRequest,
          },
        ]),
      );
    } catch (reason) {
      setError(toApiError(reason).message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BottomSheet
      isVisible={isVisible}
      animationType="fade"
      title="Sửa hạn mức Premium"
      onClose={isSaving ? () => undefined : onClose}
    >
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        style={{ flexShrink: 1 }}
        contentContainerStyle={adminStyles.stack}
      >
        <TextField
          label="Lượt mỗi ngày"
          value={requests}
          onChangeText={setRequests}
          keyboardType="number-pad"
          placeholder="Chưa cấu hình"
          editable={!isSaving}
        />
        <TextField
          label="Món mỗi lượt"
          value={suggestions}
          onChangeText={setSuggestions}
          keyboardType="number-pad"
          placeholder="Chưa cấu hình"
          editable={!isSaving}
        />
        <Text style={adminStyles.muted}>
          Để trống một hạn mức sẽ tạm dừng gợi ý AI cho gói Premium.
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
          title="Lưu hạn mức"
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
