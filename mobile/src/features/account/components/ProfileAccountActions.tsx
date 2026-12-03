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
  changeAccountPassword,
  exportAndShareAccount,
  hasPendingDeletion,
  recoverAccountDeletions,
  refreshAccount,
  requestAccountDeletion,
  updateDisplayName,
} from '@/store/account-actions';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize, spacing } from '@/theme';
import type { User } from '@/types/auth';
import type { LocalProfile } from '@/types/local-storage';
import { toApiError } from '@/utils/api-error';

type Form = 'name' | 'device' | 'password' | 'delete';
type Action = Form | 'read-device' | 'export' | 'check' | 'logout';

export function ProfileAccountActions({
  user,
  profile,
  logout,
}: {
  user: User;
  profile: LocalProfile;
  logout: () => Promise<void>;
}) {
  const running = useRef(false);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [name, setName] = useState(user.displayName);
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deviceSettings, setDeviceSettings] = useState<LocalAccountSettings | null>(null);
  const [isDeletionPending, setHasPendingDeletion] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { id, canDeleteWithPassword } = user;

  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      void hasPendingDeletion(id)
        .then((pending) => {
          if (isActive) setHasPendingDeletion(pending);
        })
        .catch(() => {});
      void refreshAccount(profile).catch(() => {});
      return () => {
        isActive = false;
      };
    }, [id, profile]),
  );

  const openForm = (next: Form | null) => {
    setForm(next);
    setName(user.displayName);
    setPassword('');
    setNewPassword('');
    setError(null);
    setNotice(null);
  };

  const run = async (action: Action, perform: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(action);
    setError(null);
    setNotice(null);
    try {
      await perform();
    } catch (error) {
      setError(toApiError(error).message);
    } finally {
      running.current = false;
      setBusy(null);
    }
  };

  const saveName = () =>
    run('name', async () => {
      await updateDisplayName(profile, name.trim());
      openForm(null);
      setNotice('Đã cập nhật tên hiển thị.');
    });

  const savePassword = () =>
    run('password', async () => {
      await changeAccountPassword(profile, { currentPassword: password, newPassword });
      openForm(null);
      setNotice('Đã đổi mật khẩu.');
    });

  const deleteAccount = () =>
    run('delete', async () => {
      const confirmationPassword = password;
      setPassword('');
      const result = await requestAccountDeletion(profile, confirmationPassword);
      if (result === 'pending') {
        openForm(null);
        setHasPendingDeletion(true);
      } else if (result === 'cleanup-pending' && !useAuthStore.getState().user) {
        Alert.alert(
          'Đã xóa tài khoản',
          'Thiết bị sẽ thử lại việc dọn dữ liệu và lịch nhắc khi ứng dụng mở lại.',
        );
      }
    });

  const openDeviceSettings = () =>
    run('read-device', async () => {
      setDeviceSettings(await readLocalAccountSettings(profile));
      openForm('device');
    });

  const saveDeviceSettings = () =>
    run('device', async () => {
      if (!deviceSettings) return;
      const timezone = deviceSettings.timezone.trim();
      try {
        new Intl.DateTimeFormat('vi', { timeZone: timezone });
      } catch {
        throw new Error('Múi giờ không hợp lệ. Hãy nhập mã như Asia/Ho_Chi_Minh.');
      }
      await saveLocalAccountSettings(profile, {
        ...deviceSettings,
        timezone,
        language: deviceSettings.language.trim(),
        currency: deviceSettings.currency.trim().toUpperCase(),
      });
      openForm(null);
      setNotice('Đã lưu tùy chọn trên thiết bị.');
    });

  const canSave =
    form === 'name'
      ? Boolean(name.trim())
      : form === 'device'
        ? Boolean(
            deviceSettings?.timezone.trim() &&
            /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(deviceSettings.language.trim()) &&
            /^[a-z]{3}$/i.test(deviceSettings.currency.trim()),
          )
        : Boolean(password) &&
          (form === 'delete' || (form === 'password' && newPassword.length >= 8));

  return (
    <View style={styles.actions}>
      <Button
        title="Đổi tên hiển thị"
        variant="secondary"
        disabled={busy !== null || form !== null}
        onPress={() => openForm('name')}
      />
      <Button
        title="Tùy chọn trên thiết bị"
        variant="secondary"
        disabled={busy !== null || form !== null}
        loading={busy === 'read-device'}
        onPress={() => void openDeviceSettings()}
      />
      {canDeleteWithPassword === true ? (
        <Button
          title="Đổi mật khẩu"
          variant="secondary"
          disabled={busy !== null || form !== null}
          onPress={() => openForm('password')}
        />
      ) : null}
      <Button
        title="Xuất dữ liệu JSON"
        variant="secondary"
        disabled={busy !== null || form !== null}
        loading={busy === 'export'}
        onPress={() => void run('export', () => exportAndShareAccount(profile))}
      />
      {canDeleteWithPassword === true ? (
        <Button
          title="Xóa tài khoản"
          variant="danger"
          disabled={busy !== null || form !== null}
          onPress={() => openForm('delete')}
        />
      ) : canDeleteWithPassword === false ? (
        <Text style={styles.secondary}>
          Yêu cầu xóa cho tài khoản Google hoặc Apple đang chờ hỗ trợ.
        </Text>
      ) : null}
      {isDeletionPending ? (
        <>
          <Text style={styles.secondary}>
            Yêu cầu xóa đang chờ xác nhận. Bạn có thể kiểm tra lại trạng thái khi có mạng.
          </Text>
          <Button
            title="Kiểm tra trạng thái yêu cầu"
            variant="secondary"
            loading={busy === 'check'}
            disabled={busy !== null || form !== null}
            onPress={() =>
              void run('check', async () => {
                await recoverAccountDeletions(id);
                setHasPendingDeletion(await hasPendingDeletion(id));
              })
            }
          />
        </>
      ) : null}
      {form ? (
        <View style={styles.actions}>
          {form === 'name' ? (
            <TextField
              label="Tên hiển thị"
              value={name}
              onChangeText={setName}
              editable={!busy}
              maxLength={100}
            />
          ) : form === 'device' && deviceSettings ? (
            <>
              <TextField
                label="Múi giờ"
                value={deviceSettings.timezone}
                onChangeText={(timezone) => setDeviceSettings({ ...deviceSettings, timezone })}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
                hint="Ví dụ Asia/Ho_Chi_Minh"
              />
              <TextField
                label="Mã ngôn ngữ"
                value={deviceSettings.language}
                onChangeText={(language) => setDeviceSettings({ ...deviceSettings, language })}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
                hint="Ví dụ vi"
              />
              <TextField
                label="Mã tiền tệ"
                value={deviceSettings.currency}
                onChangeText={(currency) => setDeviceSettings({ ...deviceSettings, currency })}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={3}
                editable={!busy}
                hint="Ví dụ VND"
              />
              <View style={styles.settingRow}>
                <Text style={styles.secondary}>Ẩn tên dịp trong thông báo mới</Text>
                <Switch
                  accessibilityLabel="Ẩn tên dịp trong thông báo mới"
                  value={deviceSettings.notificationPrivacy}
                  disabled={busy !== null}
                  onValueChange={(notificationPrivacy) =>
                    setDeviceSettings({ ...deviceSettings, notificationPrivacy })
                  }
                />
              </View>
            </>
          ) : (
            <>
              {form === 'delete' ? (
                <Text style={styles.secondary}>
                  Tài khoản, dữ liệu quà và lịch nhắc của hồ sơ này sẽ bị xóa vĩnh viễn.
                </Text>
              ) : null}
              <TextField
                label="Mật khẩu hiện tại"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete="current-password"
                editable={!busy}
              />
              {form === 'password' ? (
                <TextField
                  label="Mật khẩu mới"
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry
                  autoComplete="new-password"
                  editable={!busy}
                  maxLength={72}
                  hint="Nhập ít nhất 8 ký tự."
                />
              ) : null}
            </>
          )}
          <Button
            title={form === 'delete' ? 'Xác nhận xóa' : 'Lưu thay đổi'}
            variant={form === 'delete' ? 'danger' : 'primary'}
            loading={busy === form}
            disabled={!canSave}
            onPress={() => {
              if (form === 'name') void saveName();
              else if (form === 'device') void saveDeviceSettings();
              else if (form === 'password') void savePassword();
              else void deleteAccount();
            }}
          />
          <Button
            title="Hủy"
            variant="secondary"
            disabled={busy !== null}
            onPress={() => openForm(null)}
          />
        </View>
      ) : null}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {notice ? <Text style={styles.secondary}>{notice}</Text> : null}
      <Button
        title="Đăng xuất"
        variant="secondary"
        disabled={busy !== null || form !== null}
        loading={busy === 'logout'}
        onPress={() => void run('logout', logout)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  secondary: { fontFamily: fonts.regular, fontSize: fontSize.sm, color: colors.textMuted },
  error: { fontFamily: fonts.regular, fontSize: fontSize.sm, color: colors.danger },
});
