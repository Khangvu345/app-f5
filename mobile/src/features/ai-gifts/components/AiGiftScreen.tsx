import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Header } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { useAuthStore } from '@/store/auth.store';
import { colors, fontSize, fonts, spacing } from '@/theme';

import { useAiQuota } from '../hooks/useAiQuota';

import { AiQuotaStatus } from './AiQuotaStatus';
import { ProductSearch } from './ProductSearch';
import { ResultHistory } from './ResultHistory';

function AccountQuota() {
  const [isHistoryOpen, setHistory] = useState(false);
  const { quota, error, isLoading, refresh } = useAiQuota();
  return (
    <>
      <AiQuotaStatus
        quota={quota}
        error={error}
        isLoading={isLoading}
        onRefresh={() => void refresh()}
      />
      <Button title="Lịch sử và yêu thích" variant="secondary" onPress={() => setHistory(true)} />
      {isHistoryOpen ? <ResultHistory onClose={() => setHistory(false)} /> : null}
      <ProductSearch refresh={refresh} exhausted={quota?.requestsRemainingToday === 0} />
    </>
  );
}

export function AiGiftScreen() {
  const session = useAuthStore((state) => state.getSessionIdentity());
  const isAdmin = useAuthStore((state) => state.user?.role === 'ADMIN');
  if (isAdmin) return null;
  return (
    <Screen isFlush edges={['left', 'right']}>
      <Header title="Khám phá" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Gợi ý quà bằng AI</Text>
        {session === undefined ? (
          <Card style={styles.guest}>
            <Text style={styles.detail}>Đăng nhập để xem hạn mức gợi ý AI của bạn.</Text>
            <Button title="Đăng nhập" onPress={() => router.push('/login')} />
          </Card>
        ) : (
          <AccountQuota key={session} />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.screen, gap: spacing.md },
  guest: { padding: spacing.md, gap: spacing.sm },
  title: { color: colors.text, fontFamily: fonts.bold, fontSize: fontSize.xl },
  detail: { color: colors.textMuted, fontFamily: fonts.regular, fontSize: fontSize.base },
});
