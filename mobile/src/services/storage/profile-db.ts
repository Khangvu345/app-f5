import * as SQLite from 'expo-sqlite';

import {
  LOCAL_SCHEMA,
  LOCAL_SCHEMA_V2,
  LOCAL_MIGRATION_PREPARE_V1,
  LOCAL_MIGRATION_RESTORE_V2,
  LOCAL_MIGRATION_V3,
} from './local-schema';

const PROFILE_SCHEMA_VERSION = 3;
export class ProfileMismatchError extends Error {}
export class OccupiedProfileFileError extends Error {}

async function readVersion(db: SQLite.SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if (!row) throw new Error('Cannot read profile schema version');
  return row.user_version;
}

/** Trả kết nối đã bật FK và đã commit migration. Bên gọi đóng kết nối sau khi dùng. */
export async function openProfileDatabase(
  profileDbName: string,
  expectedOwner?: string | null,
  allowExisting = true,
): Promise<SQLite.SQLiteDatabase> {
  if (!/^giftmate-profile-[1-9][0-9]*\.db$/.test(profileDbName)) {
    throw new ProfileMismatchError('Invalid profile file name');
  }
  const db = await SQLite.openDatabaseAsync(profileDbName, { useNewConnection: true });
  try {
    await db.execAsync(
      'PRAGMA busy_timeout=10000; PRAGMA journal_mode=DELETE; PRAGMA foreign_keys=ON',
    );
    let version = await readVersion(db);
    if (!allowExisting && version !== 0) {
      throw new OccupiedProfileFileError('Profile file already exists without a registry entry');
    }
    if (version > PROFILE_SCHEMA_VERSION || version < 0) {
      throw new ProfileMismatchError('Unsupported profile schema');
    }
    if (expectedOwner !== undefined && version !== 0) {
      const row = await db.getFirstAsync<{ server_user_id: string | null }>(
        'SELECT server_user_id FROM local_profile WHERE slot=1',
      );
      if (!row || row.server_user_id !== expectedOwner) {
        throw new ProfileMismatchError('Profile owner does not match registry');
      }
    } else if (expectedOwner && version === 0) {
      throw new ProfileMismatchError('Account profile file is missing');
    }

    while (version < PROFILE_SCHEMA_VERSION) {
      const startVersion = version;
      try {
        if (version === 0) await db.execAsync(LOCAL_SCHEMA);
        else if (version === 1) {
          await db.execAsync(LOCAL_MIGRATION_PREPARE_V1);
          await db.execAsync(LOCAL_SCHEMA_V2);
          await db.execAsync(LOCAL_MIGRATION_RESTORE_V2);
        } else await db.execAsync(LOCAL_MIGRATION_V3);
      } catch (error) {
        await db.execAsync('ROLLBACK').catch(() => undefined);
        await db.execAsync('PRAGMA foreign_keys=ON');
        // Một kết nối khác có thể vừa hoàn tất chính bước nâng cấp này.
        version = await readVersion(db);
        if (version <= startVersion || version > PROFILE_SCHEMA_VERSION) throw error;
        continue;
      }
      version = await readVersion(db);
      if (version <= startVersion || version > PROFILE_SCHEMA_VERSION) {
        throw new Error('Unexpected profile schema version');
      }
    }
    return db;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}
