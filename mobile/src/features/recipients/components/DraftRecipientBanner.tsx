import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import {
  readOnboardingDraft,
  type OnboardingDraft,
} from '@/services/storage/onboarding-draft-storage';
import { colors, fonts, fontSize, spacing } from '@/theme';

/** Thẻ ở đầu danh sách người nhận khi còn nháp từ onboarding chưa đủ ngày sinh. Không có nháp thì không hiện gì. */
export function DraftRecipientBanner() {
  const [draft, setDraft] = useState<OnboardingDraft | null>(null);
  useFocusEffect(
    useCallback(() => {
      void readOnboardingDraft().then(setDraft);
    }, []),
  );

  if (!draft) return null;

  return (
    <Card style={styles.card}>
      <View style={styles.body}>
        <Text style={styles.title}>Hồ sơ nháp chưa được tạo</Text>
        <Text style={styles.text}>
          Thêm ngày sinh của {draft.name} để lưu hồ sơ và nhắc đúng dịp.
        </Text>
        <Button
          title="Thêm ngày sinh"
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
