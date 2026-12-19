import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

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
import { colors, fonts, fontSize, radius, spacing } from '@/theme';
import type { User } from '@/types/auth';
import type { LocalProfile } from '@/types/local-storage';
import { toApiError } from '@/utils/api-error';

interface Props {
  profile: LocalProfile;
  user: User;
  logout: () => Promise<void>;
}

type Action = 'export' | 'delete' | 'check' | 'logout';

const DEFAULT_SETTINGS: LocalAccountSettings = {
  timezone: 'Asia/Ho_Chi_Minh',
  language: 'vi',
  currency: 'VND',
  notificationPrivacy: true,
  remindersEnabled: true,
  reminderTime: '08:00',
};

export function ProfileDataActions({ profile, user, logout }: Props) {
  const owner = profile.ownerKey ?? user.id;
  const running = useRef(false);

  const [action, setAction] = useState<Action | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [password, setPassword] = useState('');
  const [isDeletionPending, setIsDeletionPending] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isLoadingSettings, setIsLoadingSettings] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [deviceSettings, setDeviceSettings] = useState<LocalAccountSettings>(DEFAULT_SETTINGS);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isBusy = action !== null;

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

  async function openDeviceSettings() {
    if (isSettingsOpen) {
      setIsSettingsOpen(false);
      return;
    }

    setIsSettingsOpen(true);
    setIsLoadingSettings(true);
    setError(null);
    setNotice(null);

    try {
      const settings = await readLocalAccountSettings(profile);
      setDeviceSettings(settings);
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setIsLoadingSettings(false);
    }
  }

  async function saveDeviceSettings() {
    setIsSavingSettings(true);
    setError(null);
    setNotice(null);

    try {
      await saveLocalAccountSettings(profile, deviceSettings);
      setNotice('Đã lưu tùy chọn trên thiết bị.');
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setIsSavingSettings(false);
    }
  }

  function closeForm() {
    setIsConfirmingDelete(false);
    setPassword('');
    setError(null);
  }

  async function confirmDeletion() {
    await run('delete', async () => {
      const confirmationPassword = password;
      setPassword('');

      const result = await requestAccountDeletion(profile, confirmationPassword);

      closeForm();

      if (result === 'pending') {
        setIsDeletionPending(true);
        setNotice('Yêu cầu xóa tài khoản đang chờ xác nhận.');
      }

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
        disabled={isBusy || isConfirmingDelete}
        onPress={() => void openDeviceSettings()}
      />

      {isSettingsOpen ? (
        <View style={styles.settings}>
          {isLoadingSettings ? (
            <Text style={styles.secondary}>Đang tải tùy chọn...</Text>
          ) : (
            <>
              <View style={styles.field}>
                <Text style={styles.label}>Múi giờ</Text>
                <TextInput
                  accessibilityLabel="Múi giờ"
                  value={deviceSettings.timezone}
                  onChangeText={(value) =>
                    setDeviceSettings((current) => ({
                      ...current,
                      timezone: value,
                    }))
                  }
                  style={styles.input}
                  autoCapitalize="none"
                />
              </View>

              <View style={styles.settingRow}>
                <View style={styles.settingCopy}>
                  <Text style={styles.label}>Chế độ riêng tư</Text>
                  <Text style={styles.secondary}>
                    Ẩn thông tin chi tiết trong thông báo trên màn hình khóa.
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="Chế độ riêng tư thông báo"
                  value={deviceSettings.notificationPrivacy}
                  onValueChange={(value) =>
                    setDeviceSettings((current) => ({
                      ...current,
                      notificationPrivacy: value,
                    }))
                  }
                  trackColor={{
                    false: colors.border,
                    true: colors.primary,
                  }}
                />
              </View>

              <Button
                title="Lưu tùy chọn"
                onPress={() => void saveDeviceSettings()}
                loading={isSavingSettings}
                disabled={isSavingSettings}
              />
            </>
          )}
        </View>
      ) : null}

      <Button
        title="Xuất dữ liệu JSON"
        variant="secondary"
        disabled={isBusy || isConfirmingDelete}
        loading={action === 'export'}
        onPress={() => void run('export', () => exportAndShareAccount(profile))}
      />

      {user.canDeleteWithPassword === true ? (
        <Button
          title="Xóa tài khoản"
          variant="danger"
          disabled={isBusy || isConfirmingDelete}
          onPress={() => {
            setError(null);
            setNotice(null);
            setPassword('');
            setIsConfirmingDelete(true);
          }}
        />
      ) : user.canDeleteWithPassword === false ? (
        <Text style={styles.secondary}>Chưa hỗ trợ xóa tài khoản đăng nhập bằng Google.</Text>
      ) : null}

      {isDeletionPending ? (
        <>
          <Text style={styles.secondary}>
            Yêu cầu xóa đang chờ xác nhận. Hãy kiểm tra lại khi có mạng.
          </Text>

          <Button
            title="Kiểm tra trạng thái yêu cầu"
            variant="secondary"
            disabled={isBusy || isConfirmingDelete}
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

          <Button title="Hủy" variant="secondary" disabled={isBusy} onPress={closeForm} />
        </>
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
        disabled={isBusy || isConfirmingDelete}
        loading={action === 'logout'}
        onPress={() =>
          Alert.alert('Đăng xuất', 'Bạn có chắc chắn muốn đăng xuất?', [
            { text: 'Hủy', style: 'cancel' },
            {
              text: 'Đăng xuất',
              onPress: () => void run('logout', logout),
            },
          ])
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    gap: spacing.sm,
  },
  settings: {
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  field: {
    gap: spacing.sm,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: fontSize.md,
    color: colors.text,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  settingCopy: {
    flex: 1,
    gap: 4,
  },
  secondary: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  error: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.danger,
  },
});
