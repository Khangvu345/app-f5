import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';

function exportDirectory(userId: string) {
  return new Directory(Paths.cache, 'giftmate-exports', userId);
}

export function deleteAccountExportFiles(userId: string): void {
  const directory = exportDirectory(userId);
  if (directory.exists) directory.delete();
}

export async function shareAccountExport(
  userId: string,
  json: string,
  assertCurrent: () => void,
): Promise<void> {
  if (!(await isAvailableAsync())) {
    throw new Error('Thiết bị không hỗ trợ chia sẻ tệp.');
  }
  assertCurrent();
  const directory = exportDirectory(userId);
  const file = new File(directory, `giftmate-${randomUUID()}.json`);
  try {
    try {
      directory.create({ idempotent: true, intermediates: true });
      file.create();
      await file.write(json);
    } catch {
      throw new Error('Không thể tạo tệp JSON. Vui lòng thử lại.');
    }
    assertCurrent();
    try {
      await shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json' });
    } catch {
      throw new Error('Không thể chia sẻ tệp JSON. Vui lòng thử lại.');
    }
  } finally {
    try {
      if (file.exists) file.delete();
    } catch {
      // The cache copy may be evicted by the OS or removed during account cleanup.
    }
  }
}
