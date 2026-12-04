import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Header } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { colors, fonts, fontSize, spacing } from '@/theme';

import { useEditProfile } from '../hooks/useEditProfile';

export function EditProfileScreen() {
  const form = useEditProfile();

  const handleSave = async () => {
    const isSaved = await form.submit();

    if (isSaved) {
      router.back();
    }
  };

  return (
    <Screen isFlush edges={['left', 'right']}>
      <Header variant="bar" title="Chỉnh sửa thông tin" leftLabel="Quay lại" />

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.description}>Cập nhật tên hiển thị của tài khoản.</Text>

        <TextField
          label="Tên hiển thị"
          value={form.displayName}
          onChangeText={form.setDisplayName}
          maxLength={100}
          isRequired
          placeholder="Nhập tên của bạn"
        />

        {form.error ? <Text style={styles.error}>{form.error}</Text> : null}

        <Button
          title="Lưu thay đổi"
          onPress={() => void handleSave()}
          loading={form.isSaving}
          disabled={form.isSaving}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.screen,
    gap: spacing.md,
  },
  description: {
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    color: colors.textMuted,
  },
  error: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.danger,
  },
});
