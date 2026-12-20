import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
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

type Action = 'export' | 'delete' | 'check' | 'logout';

export function ProfileDataActions({ profile, user, logout }: Props) {
  const owner = profile.ownerKey ?? user.id;
  const running = useRef(false);

  const [action, setAction] = useState<Action | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [password, setPassword] = useState('');
  const [isDeletionPending, setIsDeletionPending] = useState(false);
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
