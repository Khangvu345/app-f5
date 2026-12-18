import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import {
  readOnboardingDraft,
  type OnboardingDraft,
} from '@/services/storage/onboarding-draft-storage';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize, spacing } from '@/theme';

/**
 * Thẻ ở đầu danh sách người nhận khi hồ sơ đang mở còn nháp: thiếu ngày sinh, hoặc người nhận đã lưu
 * nhưng dịp còn chờ. Không có nháp thì không hiện gì.
 */
export function DraftRecipientBanner() {
  const profile = useAuthStore((state) => state.profile);
  const [loaded, setLoaded] = useState<{ dbName: string; draft: OnboardingDraft | null } | null>(
    null,
  );
  useFocusEffect(
    useCallback(() => {
      if (!profile) return;
      let isActive = true;
      void readOnboardingDraft(profile).then((draft) => {
        if (isActive) setLoaded({ dbName: profile.dbName, draft });
      });
      return () => {
        isActive = false;
      };
    }, [profile]),
  );

  const draft = profile && loaded?.dbName === profile.dbName ? loaded.draft : null;
  if (!draft) return null;
  const isOccasionPending = draft.recipientId !== null;

  return (
    <Card style={styles.card}>
      <View style={styles.body}>
        <Text style={styles.title}>
          {isOccasionPending ? 'Dịp đang chờ thêm' : 'Hồ sơ nháp chưa được tạo'}
        </Text>
        <Text style={styles.text}>
          {isOccasionPending
            ? `${draft.name} đã được lưu, nhưng dịp chưa được thêm. Thêm lại khi còn lượt hoặc sau khi đăng nhập.`
            : `Thêm ngày sinh của ${draft.name} để lưu hồ sơ và nhắc đúng dịp.`}
        </Text>
        <Button
          title={isOccasionPending ? 'Thêm dịp' : 'Thêm ngày sinh'}
          variant="secondary"
          onPress={() => router.push('/recipients/complete-draft')}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: spacing.screen, marginBottom: spacing.md },
  body: { padding: spacing.md, gap: spacing.sm },
  title: { fontFamily: fonts.semiBold, fontSize: fontSize.md, color: colors.text },
  text: { fontFamily: fonts.regular, fontSize: fontSize.base, color: colors.textMuted },
});
