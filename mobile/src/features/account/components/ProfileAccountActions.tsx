import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { accountApi } from '@/services/api/account.api';
import { authApi } from '@/services/api/auth.api';
import {
  hasPendingAccountDeletion,
  reconcileAccountDeletions,
  requestAccountDeletion,
  shareAccountExport,
} from '@/services/storage/account-actions';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize, spacing } from '@/theme';
import type { User } from '@/types/auth';
import type { LocalProfile } from '@/types/local-storage';
import { toApiError } from '@/utils/api-error';

type Form = 'name' | 'password' | 'delete';
type Action = Form | 'export' | 'check' | 'logout';

export function ProfileAccountActions({
  user,
  profile,
  logout,
}: {
  user: User;
  profile: LocalProfile;
  logout: () => Promise<void>;
}) {
  const updateSessionUser = useAuthStore((state) => state.updateSessionUser);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [name, setName] = useState(user.displayName);
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [hasPendingDeletion, setHasPendingDeletion] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { id, canDeleteWithPassword } = user;

  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      void hasPendingAccountDeletion(id)
        .then((pending) => {
          if (isActive) setHasPendingDeletion(pending);
        })
        .catch(() => {});
      if (canDeleteWithPassword === undefined) {
        void authApi
          .me(id)
          .then((updated) => {
            if (isActive) return updateSessionUser(updated);
          })
          .catch(() => {});
      }
      return () => {
        isActive = false;
      };
    }, [canDeleteWithPassword, id, updateSessionUser]),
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
    setBusy(action);
    setError(null);
    setNotice(null);
    try {
      await perform();
    } catch (error) {
      setError(toApiError(error).message);
    } finally {
      setBusy(null);
    }
  };

  const saveName = () =>
    run('name', async () => {
      const updated = await accountApi.updateDisplayName(id, name.trim());
      await updateSessionUser(updated);
      openForm(null);
      setNotice('Đã cập nhật tên hiển thị.');
    });

  const savePassword = () =>
    run('password', async () => {
      await accountApi.changePassword(id, password, newPassword);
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
      }
    });

  return (
    <View style={styles.actions}>
      <Button
        title="Đổi tên hiển thị"
        variant="secondary"
        disabled={busy !== null || form !== null}
        onPress={() => openForm('name')}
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
        onPress={() => void run('export', () => shareAccountExport(profile))}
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
      {hasPendingDeletion ? (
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
                await reconcileAccountDeletions();
                setHasPendingDeletion(await hasPendingAccountDeletion(id));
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
            disabled={
              form === 'name'
                ? !name.trim()
                : !password.trim() || (form === 'password' && newPassword.length < 8)
            }
            onPress={() => {
              if (form === 'name') void saveName();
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
  secondary: { fontFamily: fonts.regular, fontSize: fontSize.sm, color: colors.textMuted },
  error: { fontFamily: fonts.regular, fontSize: fontSize.sm, color: colors.danger },
});
