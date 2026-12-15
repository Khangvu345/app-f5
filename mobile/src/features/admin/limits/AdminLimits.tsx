import { useCallback, useState } from 'react';
import { Text } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { TextField } from '@/components/ui/TextField';
import { adminApi } from '@/services/api/admin.api';
import type { AccountRequest } from '@/types/account';
import type { LimitKey, PlanLimit } from '@/types/admin';
import type { User } from '@/types/auth';
import { toApiError } from '@/utils/api-error';

import { AdminScreen, adminStyles, QueryState } from '../shared/AdminScreen';
import { useAdminQuery, useAdminSession } from '../shared/use-admin-query';

function valueFor(limits: PlanLimit[], plan: User['planType'], key: LimitKey) {
  return limits.find((limit) => limit.planType === plan && limit.limitKey === key)?.limitValue;
}

interface Props {
  limits: PlanLimit[];
  session: AccountRequest;
  onSave: (limits: PlanLimit[]) => void;
}

function PremiumLimitForm({ limits, session, onSave }: Props) {
  const [requests, setRequests] = useState(
    String(valueFor(limits, 'PREMIUM', 'ai_requests_per_day') ?? ''),
  );
  const [suggestions, setSuggestions] = useState(
    String(valueFor(limits, 'PREMIUM', 'ai_suggestions_per_request') ?? ''),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    const requestsPerDay = requests.trim() ? Number(requests) : null;
    const suggestionsPerRequest = suggestions.trim() ? Number(suggestions) : null;
    if (
      requestsPerDay !== null &&
      (!/^\d+$/.test(requests.trim()) ||
        !Number.isSafeInteger(requestsPerDay) ||
        requestsPerDay < 1)
    ) {
      return setError('Số lượt mỗi ngày phải là số nguyên dương hoặc để trống.');
    }
    if (
      suggestionsPerRequest !== null &&
      (!/^\d+$/.test(suggestions.trim()) || suggestionsPerRequest < 1 || suggestionsPerRequest > 10)
    ) {
      return setError('Số món mỗi lượt phải từ 1 đến 10 hoặc để trống.');
    }

    setError('');
    setIsSaving(true);
    try {
      onSave(
        await adminApi.updateLimits(session, [
          { limitKey: 'ai_requests_per_day', limitValue: requestsPerDay },
          { limitKey: 'ai_suggestions_per_request', limitValue: suggestionsPerRequest },
        ]),
      );
    } catch (reason) {
      setError(toApiError(reason).message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card style={adminStyles.panel}>
      <Text style={adminStyles.heading}>Premium</Text>
      <TextField
        label="Lượt mỗi ngày"
        value={requests}
        onChangeText={setRequests}
        keyboardType="number-pad"
        placeholder="Chưa cấu hình"
      />
      <TextField
        label="Món mỗi lượt"
        value={suggestions}
        onChangeText={setSuggestions}
        keyboardType="number-pad"
        placeholder="Chưa cấu hình"
      />
      <Text style={adminStyles.muted}>
        Để trống một hạn mức sẽ tạm dừng gợi ý AI cho gói Premium.
      </Text>
      {error ? (
        <Text accessibilityRole="alert" style={adminStyles.error}>
          {error}
        </Text>
      ) : null}
      <Button title="Lưu hạn mức Premium" onPress={() => void save()} loading={isSaving} />
    </Card>
  );
}

export function AdminLimits() {
  const load = useCallback((session: AccountRequest) => adminApi.limits(session), []);
  const query = useAdminQuery(load);
  const session = useAdminSession();
  const [notice, setNotice] = useState('');
  const limits = query.data;

  return (
    <AdminScreen title="Hạn mức AI">
      <QueryState isLoading={query.isLoading} error={query.error} onRetry={query.reload} />
      {notice ? (
        <Text accessibilityLiveRegion="polite" style={adminStyles.text}>
          {notice}
        </Text>
      ) : null}
      {limits && session && !query.isLoading && !query.error ? (
        <>
          <Card style={adminStyles.panel}>
            <Text style={adminStyles.heading}>Free</Text>
            <Text style={adminStyles.text}>
              Lượt mỗi ngày · {valueFor(limits, 'FREE', 'ai_requests_per_day') ?? 'Chưa cấu hình'}
            </Text>
            <Text style={adminStyles.text}>
              Món mỗi lượt ·{' '}
              {valueFor(limits, 'FREE', 'ai_suggestions_per_request') ?? 'Chưa cấu hình'}
            </Text>
          </Card>
          <PremiumLimitForm
            key={JSON.stringify(limits)}
            limits={limits}
            session={session}
            onSave={(savedLimits) => {
              setNotice('Đã lưu hạn mức Premium.');
              query.setData(savedLimits);
              query.reload();
            }}
          />
        </>
      ) : null}
    </AdminScreen>
  );
}
