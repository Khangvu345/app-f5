import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Header } from '@/components/ui/Header';
import { Loading } from '@/components/ui/Loading';
import { Screen } from '@/components/ui/Screen';
import { EventTrialLimitSheet } from '@/features/events/components/EventTrialLimitSheet';
import { TrialLimitSheet } from '@/features/recipients/components/TrialLimitSheet';
import { RELATIONSHIP_LABELS } from '@/features/recipients/types/recipients.types';
import {
  clearOnboardingDraft,
  type OnboardingDraft,
} from '@/services/storage/onboarding-draft-storage';
import { colors, fonts, fontSize, spacing } from '@/theme';
import type { LocalProfile } from '@/types/local-storage';
import { toApiError } from '@/utils/api-error';

import { completeDraft } from '../api/onboarding.api';
import { useOnboardingDraft } from '../hooks/useOnboardingDraft';
import { useOnboardingStore } from '../store/onboarding.store';
import { allowsBirthWithoutYear, occasionTitle } from '../utils/onboardingDraft';

import { DateInput } from './DateInput';

const HOME = '/(app)/(tabs)';
const RECIPIENTS = '/(app)/(tabs)/recipients';

/** Màn hoàn thiện nháp: thêm ngày sinh để tạo hồ sơ thật, hoặc thêm dịp đang chờ. */
export function DraftCompletionScreen() {
  const { profile, draft, reload } = useOnboardingDraft();
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  if (!profile || draft === undefined) return <Loading />;

  if (draft === null) {
    return (
      <Screen isFlush edges={['left', 'right']}>
        <Header
          title="Hoàn thiện hồ sơ"
          variant="bar"
          leftLabel="Đóng"
          onLeftPress={() => router.replace(RECIPIENTS)}
        />
        <View style={styles.empty}>
          <Text style={styles.text}>Không còn hồ sơ nháp nào.</Text>
          <Button
            title="Về danh sách"
            variant="secondary"
            onPress={() => router.replace(RECIPIENTS)}
          />
        </View>
      </Screen>
    );
  }

  // Khóa theo hồ sơ: đổi hồ sơ thì dựng lại form, không giữ dữ liệu đang nhập của hồ sơ trước.
  return <DraftForm key={profile.dbName} profile={profile} draft={draft} />;
}

function DraftForm({ profile, draft }: { profile: LocalProfile; draft: OnboardingDraft }) {
  const isOccasionPending = draft.recipientId !== null;
  const [birthDay, setBirthDay] = useState(draft.knownBirthDay);
  const [birthMonth, setBirthMonth] = useState(draft.knownBirthMonth);
  const [birthYear, setBirthYear] = useState(draft.knownBirthYear);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDone, setIsDone] = useState(false);
  /** Bảng hết lượt dùng thử đang mở (chỉ gặp ở chế độ Khách), có nút Đăng nhập. */
  const [limit, setLimit] = useState<'recipient' | 'event' | null>(null);

  const occasionLabel = draft.occasion ? occasionTitle(draft.occasion.occasion, draft.name) : null;
  // Chọn "Tôi không nhớ năm sinh" thì năm sinh được để trống, vẫn lưu được hồ sơ.
  const isYearOptional = allowsBirthWithoutYear(draft.occasion);

  const handleSave = async () => {
    if (isSaving) return;
    const isYearMissing = !isYearOptional && !birthYear.trim();
    if (!isOccasionPending && (!birthDay.trim() || !birthMonth.trim() || isYearMissing)) {
      setError(
        isYearOptional ? 'Hãy nhập ngày và tháng sinh.' : 'Hãy nhập đủ ngày, tháng và năm sinh.',
      );
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const result = await completeDraft(profile, draft, { birthDay, birthMonth, birthYear });
      if (result.status === 'saved') {
        if (result.eventId) {
          // Dịp vừa tạo: chuyển sang bước xin quyền ở Trang chủ. Đã có quyền thì chỉ đặt nhắc mặc định.
          useOnboardingStore
            .getState()
            .setPermissionPrompt({ eventTitle: result.eventTitle ?? '', eventId: result.eventId });
          router.replace(HOME);
        } else {
          router.replace(RECIPIENTS);
        }
        return;
      }
      if (result.status === 'event-limit') {
        setIsDone(true);
        setLimit('event');
        setError(
          'Đã lưu người nhận. Hết lượt dùng thử nên dịp chưa được thêm; dịp vẫn được giữ để thêm sau khi đăng nhập.',
        );
        return;
      }
      if (result.status === 'recipient-gone') {
        setIsDone(true);
        setError('Người nhận này đã bị xóa nên không thể thêm dịp. Nháp đã được bỏ.');
        return;
      }
      if (result.status === 'invalid-occasion') {
        setError(result.message);
        return;
      }
      if (result.status === 'recipient-limit') {
        setError('Hết lượt dùng thử người nhận. Đăng nhập để tiếp tục; nháp vẫn được giữ lại.');
        setLimit('recipient');
        return;
      }
      setError('Hãy nhập đủ ngày, tháng và năm sinh.');
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setIsSaving(false);
    }
  };

  const discard = () => {
    Alert.alert('Bỏ hồ sơ nháp?', `Thông tin nháp của ${draft.name} sẽ bị xóa khỏi máy.`, [
      { text: 'Giữ lại', style: 'cancel' },
      {
        text: 'Bỏ nháp',
        style: 'destructive',
        onPress: () => {
          void clearOnboardingDraft(profile)
            .then(() => router.replace(RECIPIENTS))
            .catch(() => setError('Không bỏ được nháp. Vui lòng thử lại.'));
        },
      },
    ]);
  };

  return (
    <Screen isFlush edges={['left', 'right']}>
      <Header
        title={isOccasionPending ? 'Thêm dịp đang chờ' : 'Hoàn thiện hồ sơ'}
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
            {occasionLabel ? <Text style={styles.text}>Dịp: {occasionLabel}</Text> : null}
          </View>
        </Card>

        {isOccasionPending ? (
          <Text style={styles.hint}>
            Người nhận đã được lưu. Thêm dịp này khi bạn còn lượt hoặc đã đăng nhập.
          </Text>
        ) : (
          <>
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
              {isYearOptional
                ? 'Năm sinh có thể để trống. Dịp sẽ lặp hằng năm theo ngày và tháng.'
                : 'Cần đủ ngày, tháng và năm sinh để lưu hồ sơ. Hồ sơ chỉ được tạo sau khi có đủ thông tin này.'}
            </Text>
          </>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {isDone ? (
          <Button title="Về danh sách" onPress={() => router.replace(RECIPIENTS)} />
        ) : (
          <>
            <Button
              title={isOccasionPending ? 'Thêm dịp' : 'Lưu hồ sơ'}
              loading={isSaving}
              onPress={() => void handleSave()}
            />
            <Button title="Bỏ nháp" variant="secondary" disabled={isSaving} onPress={discard} />
          </>
        )}
      </ScrollView>
      <TrialLimitSheet isVisible={limit === 'recipient'} onClose={() => setLimit(null)} />
      <EventTrialLimitSheet isVisible={limit === 'event'} onClose={() => setLimit(null)} />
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
