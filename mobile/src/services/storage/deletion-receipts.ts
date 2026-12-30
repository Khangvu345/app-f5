import * as SecureStore from 'expo-secure-store';

export interface DeletionReceipt {
  userId: string;
  ownerKey?: string;
  secret: string;
  isConfirmed: boolean;
}

const STORAGE_KEY = 'account_deletion_receipts_v1';

function isReceipt(value: unknown): value is DeletionReceipt {
  return (
    typeof value === 'object' &&
    value !== null &&
    'userId' in value &&
    typeof value.userId === 'string' &&
    /^[1-9]\d{0,18}$/.test(value.userId) &&
    (!('ownerKey' in value) ||
      (typeof value.ownerKey === 'string' &&
        value.ownerKey.startsWith(`${value.userId}:`) &&
        /^[1-9]\d{0,18}:(?:[0-9a-f]{64}|oauth)$/.test(value.ownerKey))) &&
    'secret' in value &&
    typeof value.secret === 'string' &&
    /^[0-9a-f]{64}$/.test(value.secret) &&
    'isConfirmed' in value &&
    typeof value.isConfirmed === 'boolean'
  );
}

export const deletionReceipts = {
  async read(): Promise<DeletionReceipt[]> {
    const stored = await SecureStore.getItemAsync(STORAGE_KEY);
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed) || !parsed.every(isReceipt)) {
      throw new Error('Không thể đọc trạng thái xóa tài khoản trên thiết bị.');
    }
    return parsed;
  },

  async write(receipts: DeletionReceipt[]): Promise<void> {
    if (receipts.length === 0) {
      await SecureStore.deleteItemAsync(STORAGE_KEY);
    } else {
      await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(receipts));
    }
  },
};
