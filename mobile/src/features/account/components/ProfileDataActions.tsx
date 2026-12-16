import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, StyleSheet, Switch, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import {
  readLocalAccountSettings,
  saveLocalAccountSettings,
  type LocalAccountSettings,
} from '@/services/storage/local-storage';
import {
  exportAndShareAccount,
  hasPendingDeletion,
  recoverAccountDeletions,
  requestAccountDeletion,
} from '@/store/account-actions';
import { colors, fonts, fontSize, spacing } from '@/theme';
import type { User } from '@/types/auth';
import type { LocalProfile } from '@/types/local-storage';
import { toApiError } from '@/utils/api-error';

interface Props {
  profile: LocalProfile;
  user: User;
  logout: () => Promise<void>;
}

type Action = 'read-settings' | 'save-settings' | 'export' | 'delete' | 'check' | 'logout';

export function ProfileDataActions({ profile, user, logout }: Props) {
  const owner = profile.ownerKey ?? user.id;
  const running = useRef(false);
  const [action, setAction] = useState<Action | null>(null);
  const [settings, setSettings] = useState<LocalAccountSettings | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [password, setPassword] = useState('');
  const [isDeletionPending, setIsDeletionPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const isBusy = action !== null;
  const isEditing = settings !== null || isConfirmingDelete;

  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      void hasPendingDeletion(owner)
        .then((pending) => {
          if (isActive) setIsDeletionPending(pending);
        })
        .catch(() => {});
      return () => {
        isActive = false;
      };
    }, [owner]),
  );

  async function run(next: Action, work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setAction(next);
    setError(null);
    setNotice(null);
    try {
      await work();
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      running.current = false;
      setAction(null);
    }
  }

  function closeForm() {
    setSettings(null);
    setIsConfirmingDelete(false);
    setPassword('');
    setError(null);
  }

  async function saveSettings() {
    if (!settings) return;
    const timezone = settings.timezone.trim();
    const language = settings.language.trim();
    const currency = settings.currency.trim().toUpperCase();
    try {
      if (!timezone) throw new Error();
      new Intl.DateTimeFormat('vi', { timeZone: timezone });
    } catch {
      setError('Múi giờ không hợp lệ. Hãy nhập mã như Asia/Ho_Chi_Minh.');
      return;
    }
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(language) || !/^[A-Z]{3}$/.test(currency)) {
      setError('Hãy nhập mã ngôn ngữ và mã tiền tệ hợp lệ, ví dụ vi và VND.');
      return;
    }

    await run('save-settings', async () => {
      await saveLocalAccountSettings(profile, { ...settings, timezone, language, currency });
      closeForm();
      setNotice('Đã lưu tùy chọn trên thiết bị.');
    });
  }

  async function confirmDeletion() {
    await run('delete', async () => {
      const confirmationPassword = password;
      setPassword('');
      const result = await requestAccountDeletion(profile, confirmationPassword);
      closeForm();
      if (result === 'pending') setIsDeletionPending(true);
      if (result === 'cleanup-pending') {
        Alert.alert(
          'Đã xóa tài khoản',
          'Ứng dụng sẽ thử lại việc dọn dữ liệu và lịch nhắc trên thiết bị.',
        );
      }
    });
  }

  return (
    <View style={styles.actions}>
      <Button
        title="Tùy chọn trên thiết bị"
        variant="secondary"
        disabled={isBusy || isEditing}
        loading={action === 'read-settings'}
        onPress={() =>
          void run('read-settings', async () =>
            setSettings(await readLocalAccountSettings(profile)),
          )
        }
      />
      <Button
        title="Xuất dữ liệu JSON"
        variant="secondary"
        disabled={isBusy || isEditing}
        loading={action === 'export'}
        onPress={() => void run('export', () => exportAndShareAccount(profile))}
      />
      {user.canDeleteWithPassword === true ? (
        <Button
          title="Xóa tài khoản"
          variant="danger"
          disabled={isBusy || isEditing}
          onPress={() => {
            setError(null);
            setNotice(null);
            setIsConfirmingDelete(true);
          }}
        />
      ) : user.canDeleteWithPassword === false ? (
        <Text style={styles.secondary}>Xóa tài khoản Google hoặc Apple đang chờ hỗ trợ.</Text>
      ) : null}
      {isDeletionPending ? (
        <>
          <Text style={styles.secondary}>
            Yêu cầu xóa đang chờ xác nhận. Hãy kiểm tra lại khi có mạng.
          </Text>
          <Button
            title="Kiểm tra trạng thái yêu cầu"
            variant="secondary"
            disabled={isBusy || isEditing}
            loading={action === 'check'}
            onPress={() =>
              void run('check', async () => {
                await recoverAccountDeletions(owner);
                setIsDeletionPending(await hasPendingDeletion(owner));
              })
            }
          />
        </>
      ) : null}
      {settings ? (
        <>
          <TextField
            label="Múi giờ"
            value={settings.timezone}
            onChangeText={(timezone) => setSettings({ ...settings, timezone })}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!isBusy}
            hint="Ví dụ Asia/Ho_Chi_Minh"
          />
          <TextField
            label="Mã ngôn ngữ"
            value={settings.language}
            onChangeText={(language) => setSettings({ ...settings, language })}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!isBusy}
            hint="Ví dụ vi"
          />
          <TextField
            label="Mã tiền tệ"
            value={settings.currency}
            onChangeText={(currency) => setSettings({ ...settings, currency })}
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!isBusy}
            maxLength={3}
            hint="Ví dụ VND"
          />
          <View style={styles.settingRow}>
            <Text style={styles.secondary}>Ẩn tên dịp trong thông báo mới</Text>
            <Switch
              accessibilityLabel="Ẩn tên dịp trong thông báo mới"
              disabled={isBusy}
              value={settings.notificationPrivacy}
              onValueChange={(notificationPrivacy) =>
                setSettings({ ...settings, notificationPrivacy })
              }
            />
          </View>
          <Button
            title="Lưu tùy chọn"
            disabled={isBusy}
            loading={action === 'save-settings'}
            onPress={() => void saveSettings()}
          />
        </>
      ) : null}
      {isConfirmingDelete ? (
        <>
          <Text style={styles.secondary}>
            Tài khoản, dữ liệu quà và lịch nhắc của hồ sơ này sẽ bị xóa vĩnh viễn.
          </Text>
          <TextField
            label="Mật khẩu hiện tại"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            editable={!isBusy}
          />
          <Button
            title="Xác nhận xóa"
            variant="danger"
            disabled={isBusy || password.length === 0}
            loading={action === 'delete'}
            onPress={() => void confirmDeletion()}
          />
        </>
      ) : null}
      {isEditing ? (
        <Button title="Hủy" variant="secondary" disabled={isBusy} onPress={closeForm} />
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {notice ? <Text style={styles.secondary}>{notice}</Text> : null}
      <Button
        title="Đăng xuất"
        variant="secondary"
        disabled={isBusy || isEditing}
        loading={action === 'logout'}
        onPress={() => void run('logout', logout)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
  },
  secondary: { fontFamily: fonts.regular, fontSize: fontSize.sm, color: colors.textMuted },
  error: { fontFamily: fonts.regular, fontSize: fontSize.sm, color: colors.danger },
});
