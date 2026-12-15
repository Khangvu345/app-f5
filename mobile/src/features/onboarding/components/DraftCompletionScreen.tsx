import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Header } from '@/components/ui/Header';
import { Loading } from '@/components/ui/Loading';
import { Screen } from '@/components/ui/Screen';
import { RELATIONSHIP_LABELS } from '@/features/recipients/types/recipients.types';
import { newOperationId } from '@/services/storage/local-db';
import { clearOnboardingDraft } from '@/services/storage/onboarding-draft-storage';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize, spacing } from '@/theme';
import { toApiError } from '@/utils/api-error';

import { saveOnboarding } from '../api/onboarding.api';
import { useOnboardingDraft } from '../hooks/useOnboardingDraft';
import { occasionTitle } from '../utils/onboardingDraft';

import { DateInput } from './DateInput';

/** Màn hoàn thiện nháp: thêm ngày sinh để tạo hồ sơ thật và dịp đã chọn ở onboarding. */
export function DraftCompletionScreen() {
  const profile = useAuthStore((state) => state.profile);
  const { draft, reload, clear } = useOnboardingDraft();
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDone, setIsDone] = useState(false);
  // Mã thao tác giữ nguyên khi thử lại, để lần lưu sau không tạo bản ghi trùng.
  const recipientOperationId = useRef(newOperationId('draft-recipient'));
  const eventOperationId = useRef(newOperationId('draft-event'));

  if (draft === undefined) return <Loading />;

  const goToList = () => router.replace('/(app)/(tabs)/recipients');

  if (draft === null) {
    return (
      <Screen isFlush edges={['left', 'right']}>
        <Header title="Hoàn thiện hồ sơ" variant="bar" leftLabel="Đóng" onLeftPress={goToList} />
        <View style={styles.empty}>
          <Text style={styles.text}>Không còn hồ sơ nháp nào.</Text>
          <Button title="Về danh sách" variant="secondary" onPress={goToList} />
        </View>
      </Screen>
    );
  }

  const handleSave = async () => {
    if (!profile || isSaving) return;
    if (!birthDay.trim() || !birthMonth.trim() || !birthYear.trim()) {
      setError('Hãy nhập đủ ngày, tháng và năm sinh.');
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const result = await saveOnboarding(
        profile,
        {
          name: draft.name,
          relationship: draft.relationship,
          birthDay,
          birthMonth,
          birthYear,
        },
        draft.occasion,
        {
          recipientOperationId: recipientOperationId.current,
          eventOperationId: draft.occasion ? eventOperationId.current : '',
          savedRecipientId: null,
        },
        () => undefined,
      );
      if (result.status === 'saved') {
        await clear();
        goToList();
        return;
      }
      if (result.status === 'limit-reached' && result.recipientId) {
        // Người nhận đã được lưu, chỉ dịp bị chặn: xóa nháp để không tạo trùng người nhận.
        await clearOnboardingDraft();
        setIsDone(true);
        setError(
          'Đã lưu người nhận. Hết lượt dùng thử nên dịp chưa được thêm; đăng nhập để thêm dịp.',
        );
        return;
      }
      if (result.status === 'limit-reached') {
        setError('Hết lượt dùng thử người nhận. Đăng nhập để tiếp tục; nháp vẫn được giữ lại.');
        return;
      }
      setError('Hãy nhập đủ ngày, tháng và năm sinh.');
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Screen isFlush edges={['left', 'right']}>
      <Header
        title="Hoàn thiện hồ sơ"
        variant="bar"
        leftLabel="Huỷ"
        onLeftPress={() => router.back()}
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card>
          <View style={styles.summary}>
            <Text style={styles.name}>{draft.name}</Text>
            {draft.relationship ? (
              <Text style={styles.text}>{RELATIONSHIP_LABELS[draft.relationship]}</Text>
            ) : null}
            {draft.occasion ? (
              <Text style={styles.text}>
                Dịp: {occasionTitle(draft.occasion.occasion, draft.name)}
              </Text>
            ) : null}
          </View>
        </Card>

        <Text style={styles.sectionTitle}>Ngày sinh *</Text>
        <View style={styles.birthRow}>
          <DateInput
            label="Ngày"
            value={birthDay}
            placeholder="DD"
            maxLength={2}
            hasError={!!error && !birthDay.trim()}
            onChange={setBirthDay}
          />
          <DateInput
            label="Tháng"
            value={birthMonth}
            placeholder="MM"
            maxLength={2}
            hasError={!!error && !birthMonth.trim()}
            onChange={setBirthMonth}
          />
          <DateInput
            label="Năm"
            value={birthYear}
            placeholder="YYYY"
            maxLength={4}
            hasError={!!error && !birthYear.trim()}
            onChange={setBirthYear}
          />
        </View>
        <Text style={styles.hint}>
          Cần đủ ngày, tháng và năm sinh để lưu hồ sơ. Hồ sơ chỉ được tạo sau khi có đủ thông tin
          này.
        </Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {isDone ? (
          <Button title="Về danh sách" onPress={goToList} />
        ) : (
          <Button title="Lưu hồ sơ" loading={isSaving} onPress={() => void handleSave()} />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.screen, gap: spacing.md },
  empty: { padding: spacing.screen, gap: spacing.md },
  summary: { padding: spacing.md, gap: spacing.xs },
  name: { fontFamily: fonts.semiBold, fontSize: fontSize.lg, color: colors.text },
  text: { fontFamily: fonts.regular, fontSize: fontSize.base, color: colors.textMuted },
  sectionTitle: { fontFamily: fonts.semiBold, fontSize: fontSize.sm, color: colors.text },
  birthRow: { flexDirection: 'row', gap: spacing.sm + 2 },
  hint: { fontFamily: fonts.regular, fontSize: fontSize.sm, color: colors.textMuted },
  error: { fontFamily: fonts.regular, fontSize: fontSize.sm, color: colors.danger },
});
