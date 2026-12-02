import { getRandomBytesAsync } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as SQLite from 'expo-sqlite';

import { notificationScheduler } from '@/features/notifications/api/notification.scheduler';
import { accountApi } from '@/services/api/account.api';
import { useAuthStore } from '@/store/auth.store';
import type { LocalProfile } from '@/types/local-storage';
import { ApiError, toApiError } from '@/utils/api-error';

import { buildAccountExport } from './account-export';
import {
  cleanupDeletedAccount,
  discardUnconfirmedAccountDeletion,
  listAccountDeletionAttempts,
  markAccountDeletionConfirmed,
  saveAccountDeletionAttempt,
  type AccountDeletionAttempt,
} from './local-storage';

let deletionQueue: Promise<unknown> = Promise.resolve();
function serializeDeletion<T>(work: () => Promise<T>): Promise<T> {
  const job = deletionQueue.then(work);
  deletionQueue = job.catch(() => undefined);
  return job;
}

function exportDirectory(owner: string) {
  return new Directory(Paths.cache, 'giftmate-exports', owner);
}

export async function shareAccountExport(profile: LocalProfile) {
  const owner = profile.serverUserId;
  if (!owner) throw new ApiError('Vui lòng đăng nhập để xuất dữ liệu.');
  if (!(await Sharing.isAvailableAsync())) {
    throw new ApiError('Thiết bị hiện chưa hỗ trợ chia sẻ tệp.');
  }
  const account = await accountApi.exportAccount(owner);
  const payload = await buildAccountExport(profile, account);
  if (useAuthStore.getState().profile?.dbName !== profile.dbName) {
    throw new ApiError('Phiên đăng nhập đã thay đổi. Vui lòng thử lại.');
  }

  const directory = exportDirectory(owner);
  directory.create({ idempotent: true, intermediates: true });
  const file = new File(directory, 'GiftMate.json');
  file.create({ overwrite: true });
  await file.write(JSON.stringify(payload, null, 2));
  if (useAuthStore.getState().profile?.dbName !== profile.dbName) {
    if (file.exists) file.delete();
    throw new ApiError('Phiên đăng nhập đã thay đổi. Vui lòng thử lại.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle: 'Xuất dữ liệu GiftMate',
  });
}

function databaseExists(dbName: string) {
  const path = SQLite.defaultDatabaseDirectory;
  return new File(path.startsWith('file:') ? path : `file://${path}`, dbName).exists;
}

async function finishDeletion(attempt: Pick<AccountDeletionAttempt, 'owner' | 'secret'>) {
  await markAccountDeletionConfirmed(attempt.secret);
  await useAuthStore.getState().clearSession(attempt.owner);
  const directory = exportDirectory(attempt.owner);
  if (directory.exists) directory.delete();
  await cleanupDeletedAccount(attempt.secret, notificationScheduler, databaseExists);
}

export function reconcileAccountDeletions(confirmedOnly = false): Promise<void> {
  return serializeDeletion(async () => {
    const attempts = await listAccountDeletionAttempts();
    const cleanedOwners = new Set<string>();
    for (const attempt of attempts) {
      if (cleanedOwners.has(attempt.owner) || (confirmedOnly && !attempt.confirmed)) continue;
      try {
        if (attempt.confirmed || (await accountApi.deletionCompleted(attempt.secret))) {
          await finishDeletion(attempt);
          cleanedOwners.add(attempt.owner);
        }
      } catch {
        // The journal survives network, OS, and filesystem failures for a later retry.
      }
    }
  });
}

export async function hasPendingAccountDeletion(owner: string) {
  return (await listAccountDeletionAttempts()).some((attempt) => attempt.owner === owner);
}

export function requestAccountDeletion(profile: LocalProfile, password: string) {
  return serializeDeletion(async (): Promise<'deleted' | 'pending'> => {
    const owner = profile.serverUserId;
    const state = useAuthStore.getState();
    if (!owner || state.user?.id !== owner || !state.user.canDeleteWithPassword) {
      throw new ApiError('Tài khoản này chưa hỗ trợ xóa bằng mật khẩu.');
    }
    const bytes = await getRandomBytesAsync(32);
    const secret = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    await saveAccountDeletionAttempt(profile, secret);
    try {
      await accountApi.deleteAccount(owner, password, secret);
    } catch (error) {
      const failure = toApiError(error);
      if (
        failure.code === 'WRONG_PASSWORD' ||
        failure.code === 'PASSWORD_NOT_AVAILABLE' ||
        failure.code === 'SESSION_CHANGED'
      ) {
        await discardUnconfirmedAccountDeletion(secret);
        throw failure;
      }
      const isDeleted = await accountApi.deletionCompleted(secret).catch(() => false);
      if (!isDeleted) return 'pending';
    }
    await finishDeletion({ owner, secret });
    return 'deleted';
  });
}
