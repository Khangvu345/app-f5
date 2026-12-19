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
  // Đủ ngày sinh mà chưa lưu được nghĩa là nháp được giữ vì hết lượt người nhận.
  const hasFullBirth = !!(draft.knownBirthDay && draft.knownBirthMonth && draft.knownBirthYear);
  const isGuest = profile?.serverUserId === null;
  const content = isOccasionPending
    ? {
        title: 'Dịp đang chờ thêm',
        text: isGuest
          ? `${draft.name} đã được lưu, nhưng dịp chưa được thêm vì hết lượt dùng thử. Đăng nhập rồi thêm lại.`
          : `${draft.name} đã được lưu, nhưng dịp chưa được thêm. Thêm dịp ngay để được nhắc đúng ngày.`,
        action: 'Thêm dịp',
      }
    : hasFullBirth
      ? {
          title: 'Hồ sơ nháp chưa được lưu',
          text: isGuest
            ? `Hồ sơ của ${draft.name} chưa được lưu vì hết lượt dùng thử. Đăng nhập rồi lưu lại.`
            : `Hồ sơ của ${draft.name} chưa được lưu. Lưu ngay để được nhắc đúng dịp.`,
          action: 'Lưu hồ sơ',
        }
      : {
          title: 'Hồ sơ nháp chưa được tạo',
          text: `Thêm ngày sinh của ${draft.name} để lưu hồ sơ và nhắc đúng dịp.`,
          action: 'Thêm ngày sinh',
        };

  return (
    <Card style={styles.card}>
      <View style={styles.body}>
        <Text style={styles.title}>{content.title}</Text>
        <Text style={styles.text}>{content.text}</Text>
        <Button
          title={content.action}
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
