import { getRandomBytesAsync } from 'expo-crypto';

import { notificationScheduler } from '@/features/notifications/api/notification.scheduler';
import { accountApi } from '@/services/api/account.api';
import { deletionReceipts, type DeletionReceipt } from '@/services/storage/deletion-receipts';
import { deleteLocalAccountProfile, exportLocalProfile } from '@/services/storage/local-storage';
import {
  deleteAccountExportFiles,
  shareAccountExport,
} from '@/services/storage/share-account-export';
import type { AccountRequest, ChangePasswordPayload } from '@/types/account';
import type { LocalProfile } from '@/types/local-storage';
import { ApiError, toApiError } from '@/utils/api-error';

import { useAuthStore } from './auth.store';

function currentRequest(profile: LocalProfile): AccountRequest {
  const { profile: active, user, getSessionIdentity } = useAuthStore.getState();
  const expectedSession = getSessionIdentity();
  if (
    active !== profile ||
    !user ||
    user.id !== profile.serverUserId ||
    expectedSession === undefined
  ) {
    throw new ApiError(
      'Phiên đăng nhập đã thay đổi. Vui lòng thử lại.',
      undefined,
      'SESSION_CHANGED',
    );
  }
  return { expectedUserId: user.id, expectedSession };
}

function assertCurrent(profile: LocalProfile, request: AccountRequest) {
  if (currentRequest(profile).expectedSession !== request.expectedSession) {
    throw new ApiError(
      'Phiên đăng nhập đã thay đổi. Vui lòng thử lại.',
      undefined,
      'SESSION_CHANGED',
    );
  }
}

export async function refreshAccount(profile: LocalProfile) {
  const request = currentRequest(profile);
  const original = useAuthStore.getState().user;
  const [user, settings] = await Promise.all([
    accountApi.me(request),
    accountApi.settings(request),
  ]);
  assertCurrent(profile, request);
  if (useAuthStore.getState().user === original) {
    await useAuthStore.getState().updateUser({ ...user, ...settings }, profile);
  }
}

export async function updateDisplayName(profile: LocalProfile, displayName: string) {
  const request = currentRequest(profile);
  const user = await accountApi.updateMe(request, displayName);
  assertCurrent(profile, request);
  await useAuthStore.getState().updateUser(user, profile);
}

export async function changeAccountPassword(profile: LocalProfile, payload: ChangePasswordPayload) {
  const request = currentRequest(profile);
  await accountApi.changePassword(request, payload);
  assertCurrent(profile, request);
}

export async function exportAndShareAccount(profile: LocalProfile) {
  const request = currentRequest(profile);
  const { user, settings, exportedAt } = await accountApi.exportMe(request);
  if (user.id !== request.expectedUserId) {
    throw new ApiError('Dữ liệu xuất không khớp với tài khoản đang mở.');
  }
  assertCurrent(profile, request);
  const local = await exportLocalProfile(profile);
  const data = {
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      status: user.status,
      planType: user.planType,
      canDeleteWithPassword: user.canDeleteWithPassword,
    },
    settings: { displayName: settings.displayName, planType: settings.planType },
    exportedAt,
    deviceSettings: local.settings,
    data: local.data,
  };
  await shareAccountExport(request.expectedUserId, JSON.stringify(data, null, 2), () =>
    assertCurrent(profile, request),
  );
}

let deletionQueue: Promise<unknown> = Promise.resolve();

function serializeDeletion<T>(work: () => Promise<T>): Promise<T> {
  const task = deletionQueue.then(work);
  deletionQueue = task.catch(() => undefined);
  return task;
}

function forgetReceipt(receipts: DeletionReceipt[], receipt: DeletionReceipt) {
  return deletionReceipts.write(receipts.filter((candidate) => candidate !== receipt));
}

async function finishDeletion(
  receipts: DeletionReceipt[],
  receipt: DeletionReceipt,
): Promise<'deleted' | 'cleanup-pending'> {
  if (!receipt.isConfirmed) {
    receipt.isConfirmed = true;
    await deletionReceipts.write(receipts);
  }
  await useAuthStore.getState().endDeletedSession(receipt.ownerKey ?? receipt.userId);
  try {
    deleteAccountExportFiles(receipt.userId);
    await deleteLocalAccountProfile(receipt.ownerKey ?? receipt.userId, notificationScheduler);
    await forgetReceipt(receipts, receipt);
    receipts.splice(receipts.indexOf(receipt), 1);
    return 'deleted';
  } catch {
    // Keep the confirmed receipt to retry device cleanup after a filesystem or OS error.
    return 'cleanup-pending';
  }
}

export function recoverAccountDeletions(owner?: string) {
  return serializeDeletion(async () => {
    const receipts = await deletionReceipts.read();
    const matching = receipts.filter(
      (receipt) => owner === undefined || (receipt.ownerKey ?? receipt.userId) === owner,
    );
    for (const receipt of matching.filter((candidate) => candidate.isConfirmed)) {
      await finishDeletion(receipts, receipt);
    }
    const confirmed = await Promise.all(
      matching
        .filter((receipt) => !receipt.isConfirmed)
        .map(async (receipt) => {
          const isDeleted = await accountApi.deletionStatus(receipt.secret).catch(() => false);
          return isDeleted ? receipt : null;
        }),
    );
    for (const receipt of confirmed) {
      if (receipt) await finishDeletion(receipts, receipt);
    }
  });
}

export async function hasPendingDeletion(owner: string) {
  const receipts = await deletionReceipts.read();
  return receipts.some((receipt) => (receipt.ownerKey ?? receipt.userId) === owner);
}

export async function requestAccountDeletion(profile: LocalProfile, password: string) {
  const request = currentRequest(profile);
  return serializeDeletion(async (): Promise<'deleted' | 'pending' | 'cleanup-pending'> => {
    assertCurrent(profile, request);
    if (useAuthStore.getState().user?.canDeleteWithPassword !== true) {
      throw new ApiError('Tài khoản này chưa hỗ trợ xóa bằng mật khẩu.');
    }

    const receipts = await deletionReceipts.read();
    const existing = receipts.find(
      (receipt) =>
        (receipt.ownerKey ?? receipt.userId) === (profile.ownerKey ?? request.expectedUserId),
    );
    if (
      existing &&
      (existing.isConfirmed ||
        (await accountApi.deletionStatus(existing.secret).catch(() => false)))
    ) {
      return finishDeletion(receipts, existing);
    }

    assertCurrent(profile, request);
    const receipt = existing ?? (await createReceipt(request.expectedUserId, profile.ownerKey));
    if (!existing) {
      receipts.push(receipt);
      await deletionReceipts.write(receipts);
    }
    try {
      assertCurrent(profile, request);
    } catch (error) {
      if (!existing) await forgetReceipt(receipts, receipt);
      throw error;
    }

    let isConfirmed: boolean;
    try {
      isConfirmed =
        (await accountApi.deleteMe(request, { password, deletionSecret: receipt.secret })) === 204;
    } catch (error) {
      const failure = toApiError(error);
      if (
        failure.code === 'WRONG_PASSWORD' ||
        failure.code === 'PASSWORD_NOT_AVAILABLE' ||
        failure.status === 400
      ) {
        if (!existing) await forgetReceipt(receipts, receipt);
        throw failure;
      }
      isConfirmed = false;
    }
    if (!isConfirmed && !(await accountApi.deletionStatus(receipt.secret).catch(() => false))) {
      return 'pending';
    }
    return finishDeletion(receipts, receipt);
  });
}

async function createReceipt(userId: string, ownerKey?: string): Promise<DeletionReceipt> {
  const bytes = await getRandomBytesAsync(32);
  return {
    userId,
    ownerKey,
    secret: Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(''),
    isConfirmed: false,
  };
}
