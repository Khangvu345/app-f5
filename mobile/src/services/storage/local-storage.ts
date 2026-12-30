import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import * as SQLite from 'expo-sqlite';

import type {
  GuardedWrite,
  LocalProfile,
  ReminderScheduler,
  ReminderWrite,
  TrialKind,
} from '@/types/local-storage';

import {
  LOCAL_MIGRATION_RECIPIENTS_V4,
  LOCAL_MIGRATION_RESULTS_V5,
  LOCAL_MIGRATION_PREPARE_V1,
  LOCAL_MIGRATION_RESTORE_V2,
  LOCAL_MIGRATION_SNOOZE_V3,
  LOCAL_SCHEMA,
} from './local-schema';
import { clearOnboardingDraftsFor } from './onboarding-draft-cleanup';
import {
  readProfileExport,
  readProfileSettings,
  writeProfileSettings,
  type LocalAccountSettings,
} from './profile-export';
import { mergeProfiles } from './profile-merge';

export type { LocalProfile } from '@/types/local-storage';
export type { LocalAccountSettings, LocalProfileExport } from './profile-export';

const REGISTRY = 'giftmate-installation.db';
const LIMITS: Record<TrialKind, number> = { recipient: 2, event: 3, reminder: 3, idea: 5 };
async function registry(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(REGISTRY, { useNewConnection: true });
  await db.execAsync(`PRAGMA busy_timeout=10000; PRAGMA journal_mode=DELETE; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS profiles (id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT UNIQUE, is_guest INTEGER NOT NULL DEFAULT 0);
    CREATE UNIQUE INDEX IF NOT EXISTS one_guest ON profiles(is_guest) WHERE is_guest=1;
    CREATE TABLE IF NOT EXISTS link_intents (source_id INTEGER PRIMARY KEY, owner TEXT NOT NULL, FOREIGN KEY(source_id) REFERENCES profiles(id));
    CREATE TABLE IF NOT EXISTS link_history (source_id INTEGER PRIMARY KEY, owner TEXT NOT NULL, target_id INTEGER NOT NULL, FOREIGN KEY(source_id) REFERENCES profiles(id), FOREIGN KEY(target_id) REFERENCES profiles(id));
    CREATE TABLE IF NOT EXISTS operations (operation_id TEXT PRIMARY KEY, kind TEXT NOT NULL, profile_id INTEGER NOT NULL, state TEXT NOT NULL, charged INTEGER NOT NULL DEFAULT 1, payload TEXT, FOREIGN KEY(profile_id) REFERENCES profiles(id));
    CREATE TABLE IF NOT EXISTS deleted_profile_trial_usage (kind TEXT PRIMARY KEY, usage INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS profile_deletions (owner TEXT PRIMARY KEY, plan TEXT NOT NULL);`);
  return db;
}
function name(id: number): string {
  return `giftmate-profile-${id}.db`;
}
function idFromProfile(profile: LocalProfile): number {
  const match = /^giftmate-profile-([1-9][0-9]*)\.db$/.exec(profile.dbName);
  if (!match) throw new Error('Invalid profile');
  return Number(match[1]);
}
function validOwner(owner: string): void {
  if (
    !/^[1-9][0-9]*$/.test(owner) ||
    owner.length > 19 ||
    (owner.length === 19 && owner > '9223372036854775807')
  ) {
    throw new Error('Invalid account ID');
  }
}
// Keep the API ID and local_profile.server_user_id decimal. Only the installation
// registry needs to distinguish accounts from different instances of the backend.
export async function accountKey(id: string, email: string | null | undefined) {
  validOwner(id);
  if (email === undefined) return id; // Existing ID-only storage callers.
  const identity = email
    ? await digestStringAsync(CryptoDigestAlgorithm.SHA256, email.trim().toLowerCase())
    : 'oauth';
  return `${id}:${identity}`;
}

function ownerId(owner: string | null) {
  return owner?.split(':')[0] ?? null;
}

function profileHandle(id: number, owner: string | null): LocalProfile {
  const serverUserId = ownerId(owner);
  return {
    dbName: name(id),
    serverUserId,
    ...(owner && owner !== serverUserId ? { ownerKey: owner } : {}),
  };
}

// Upgrade an ID-only installation in the same transaction as the lookup.
// A successful registration must never claim an existing account file.
async function upgradeLegacyOwner(db: SQLite.SQLiteDatabase, id: string, owner: string) {
  if (id === owner) return;
  await assertNotDeleting(db, id);
  if (await db.getFirstAsync('SELECT 1 FROM profiles WHERE owner GLOB ?', `${id}:*`)) return;
  await db.runAsync('UPDATE profiles SET owner=? WHERE owner=?', owner, id);
  await db.runAsync('UPDATE link_history SET owner=? WHERE owner=?', owner, id);
  await db.runAsync('UPDATE link_intents SET owner=? WHERE owner=?', owner, id);
}

class OccupiedProfileFileError extends Error {}
export class MissingLocalProfileError extends Error {}

export async function initialize(
  id: number,
  expectedOwner: string | null,
  allowExisting = true,
): Promise<void> {
  const db = await SQLite.openDatabaseAsync(name(id), { useNewConnection: true });
  try {
    await db.execAsync(
      'PRAGMA busy_timeout=10000; PRAGMA journal_mode=DELETE; PRAGMA foreign_keys=ON',
    );
    const readVersion = async () =>
      (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version;
    const version = await readVersion();
    if (version === undefined || version < 0 || version > 5) {
      throw new Error('Unsupported profile schema');
    }
    if (!allowExisting && version !== 0) {
      throw new OccupiedProfileFileError('Profile file already exists without a registry entry');
    }
    if (allowExisting && version === 0) {
      // Hồ sơ đã đăng ký có thể đang thiếu file sau khi khôi phục một phần.
      throw new MissingLocalProfileError('Registered profile file is missing');
    }
    if (version !== 0) {
      const profile = await db.getFirstAsync<{ server_user_id: string | null }>(
        'SELECT server_user_id FROM local_profile WHERE slot=1',
      );
      if (!profile || profile.server_user_id !== expectedOwner) {
        throw new Error('Profile owner does not match registry');
      }
    }
    if (version < 2) {
      try {
        if (version === 1) await db.execAsync(LOCAL_MIGRATION_PREPARE_V1);
        await db.execAsync(LOCAL_SCHEMA);
        if (version === 1) await db.execAsync(LOCAL_MIGRATION_RESTORE_V2);
      } catch (error) {
        await db.execAsync('ROLLBACK').catch(() => undefined);
        await db.execAsync('PRAGMA foreign_keys=ON');
        const current = await readVersion();
        // Another opener may have completed the same upgrade while this connection waited.
        if (current !== 2 && current !== 3 && current !== 4 && current !== 5) throw error;
      }
    }
    if (version !== 3 && (await readVersion()) === 2) {
      try {
        await db.execAsync(LOCAL_MIGRATION_SNOOZE_V3);
      } catch (error) {
        await db.execAsync('ROLLBACK').catch(() => undefined);
        if (((await readVersion()) ?? 0) < 3) throw error;
      }
    }
    if ((await readVersion()) === 3) {
      try {
        await db.execAsync(LOCAL_MIGRATION_RECIPIENTS_V4);
      } catch (error) {
        await db.execAsync('ROLLBACK').catch(() => undefined);
        await db.execAsync('PRAGMA foreign_keys=ON');
        if (((await readVersion()) ?? 0) < 4) throw error;
      }
    }
    if ((await readVersion()) === 4) {
      try {
        await db.execAsync(LOCAL_MIGRATION_RESULTS_V5);
      } catch (error) {
        await db.execAsync('ROLLBACK').catch(() => undefined);
        if ((await readVersion()) !== 5) throw error;
      }
    }
  } finally {
    await db.closeAsync();
  }
}
async function attach(db: SQLite.SQLiteDatabase, id: number, alias: string): Promise<void> {
  await db.runAsync(
    `ATTACH DATABASE ? AS ${alias}`,
    `${SQLite.defaultDatabaseDirectory}/${name(id)}`,
  );
  await db.execAsync(`PRAGMA ${alias}.journal_mode=DELETE`);
}
async function tx<T>(db: SQLite.SQLiteDatabase, fn: () => Promise<T>): Promise<T> {
  await db.execAsync('BEGIN IMMEDIATE');
  try {
    const value = await fn();
    await db.execAsync('COMMIT');
    return value;
  } catch (error) {
    await db.execAsync('ROLLBACK').catch(() => undefined);
    throw error;
  }
}
async function profileRow(
  db: SQLite.SQLiteDatabase,
  id: number,
): Promise<{ owner: string | null; is_guest: number } | null> {
  return db.getFirstAsync('SELECT owner, is_guest FROM profiles WHERE id=?', id);
}

async function assertNotDeleting(db: SQLite.SQLiteDatabase, owner: string | null) {
  if (owner && (await db.getFirstAsync('SELECT 1 FROM profile_deletions WHERE owner=?', owner))) {
    throw new Error('Profile deletion is in progress');
  }
}

async function assertActiveProfile(db: SQLite.SQLiteDatabase, id: number, active: LocalProfile) {
  const profile = await profileRow(db, id);
  if (
    !profile ||
    ownerId(profile.owner) !== active.serverUserId ||
    profile.owner !== (active.ownerKey ?? active.serverUserId) ||
    (!profile.owner && !profile.is_guest)
  ) {
    throw new Error('Profile is no longer active');
  }
  await assertNotDeleting(db, profile.owner);
  return profile;
}
export async function openGuestProfile(): Promise<LocalProfile> {
  const db = await registry();
  try {
    const id = await tx(db, async () => {
      const row = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM profiles WHERE is_guest=1',
      );
      if (!row) {
        for (;;) {
          const result = await db.runAsync('INSERT INTO profiles(is_guest) VALUES(1)');
          try {
            await initialize(result.lastInsertRowId, null, false);
            return result.lastInsertRowId;
          } catch (error) {
            if (!(error instanceof OccupiedProfileFileError)) throw error;
            await db.runAsync('DELETE FROM profiles WHERE id=?', result.lastInsertRowId);
          }
        }
      }
      await initialize(row.id, null);
      return row.id;
    });
    return { dbName: name(id), serverUserId: null };
  } finally {
    await db.closeAsync();
  }
}
export async function openAccountProfile(
  serverUserId: string,
  email?: string | null,
): Promise<LocalProfile> {
  const owner = await accountKey(serverUserId, email);
  const db = await registry();
  try {
    return await tx(db, async () => {
      await assertNotDeleting(db, owner);
      await upgradeLegacyOwner(db, serverUserId, owner);
      const row = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM profiles WHERE owner=?',
        owner,
      );
      if (!row) throw new Error('Account profile not found');
      await initialize(row.id, serverUserId);
      return profileHandle(row.id, owner);
    });
  } finally {
    await db.closeAsync();
  }
}
export async function linkGuestProfile(
  serverUserId: string,
  sourceProfile?: LocalProfile,
  accountInfo?: { email: string | null; isRegistration?: boolean },
): Promise<LocalProfile> {
  const owner = await accountKey(serverUserId, accountInfo?.email);
  // Ensure both files exist before entering the multi-database transaction.
  const guest = sourceProfile ?? (await openGuestProfile());
  if (guest.serverUserId !== null) throw new Error('Source must be a guest profile');
  const sourceId = idFromProfile(guest);
  const db = await registry();
  try {
    const linked = await tx(db, async () => {
      await assertNotDeleting(db, owner);
      if (!accountInfo?.isRegistration) await upgradeLegacyOwner(db, serverUserId, owner);
      const completed = await db.getFirstAsync<{ owner: string; target_id: number }>(
        'SELECT owner,target_id FROM link_history WHERE source_id=?',
        sourceId,
      );
      if (completed) {
        if (completed.owner !== owner) {
          throw new Error('Guest profile already linked to another account');
        }
        return completed.target_id;
      }
      const pending = await db.getFirstAsync<{ owner: string }>(
        'SELECT owner FROM link_intents WHERE source_id=?',
        sourceId,
      );
      if (pending && pending.owner !== owner) {
        throw new Error('Guest profile is awaiting another account');
      }
      if (!pending) {
        await db.runAsync('INSERT INTO link_intents VALUES(?,?)', sourceId, owner);
      }
      return null;
    });
    if (linked !== null) return profileHandle(linked, owner);
    return await tx(db, async () => {
      await assertNotDeleting(db, owner);
      const intent = await db.getFirstAsync<{ owner: string }>(
        'SELECT owner FROM link_intents WHERE source_id=?',
        sourceId,
      );
      if (intent?.owner !== owner) {
        const completed = await db.getFirstAsync<{ target_id: number }>(
          'SELECT target_id FROM link_history WHERE source_id=? AND owner=?',
          sourceId,
          owner,
        );
        if (completed) return profileHandle(completed.target_id, owner);
        throw new Error('Profile link changed; retry');
      }
      const source = await profileRow(db, sourceId);
      let account = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM profiles WHERE owner=?',
        owner,
      );
      if (!source || source.is_guest !== 1 || source.owner !== null) {
        throw new Error('Profile changed; retry');
      }
      await initialize(sourceId, null);
      await attach(db, sourceId, 'source');
      if (account && accountInfo?.isRegistration) {
        // A reset can reissue even the same ID/email pair. Keep the old file
        // unassigned and out of the guest pool. Retries use link_history above.
        await db.runAsync('UPDATE profiles SET owner=NULL WHERE id=?', account.id);
        await db.runAsync(
          "UPDATE link_history SET owner='retired:' || target_id WHERE target_id=?",
          account.id,
        );
        account = null;
      }
      if (account) {
        await initialize(account.id, serverUserId);
        await attach(db, account.id, 'target');
      }
      const sourceOwner = await db.getFirstAsync<{ server_user_id: string | null }>(
        'SELECT server_user_id FROM source.local_profile WHERE slot=1',
      );
      if (!sourceOwner || sourceOwner.server_user_id !== null) {
        throw new Error('Guest profile owner does not match registry');
      }
      if (account) {
        const targetOwner = await db.getFirstAsync<{ server_user_id: string | null }>(
          'SELECT server_user_id FROM target.local_profile WHERE slot=1',
        );
        if (!targetOwner || targetOwner.server_user_id !== serverUserId) {
          throw new Error('Account profile owner does not match registry');
        }
      }
      const pendingReminder = await db.getFirstAsync(
        "SELECT 1 FROM operations WHERE profile_id=? AND kind='reminder' AND state='pending'",
        sourceId,
      );
      if (pendingReminder) throw new Error('Reconcile pending reminders before linking');
      if (!account) {
        await db.runAsync(
          'UPDATE source.local_profile SET server_user_id=?, sync_enabled=0 WHERE slot=1 AND server_user_id IS NULL',
          serverUserId,
        );
        await db.runAsync('UPDATE profiles SET owner=?, is_guest=0 WHERE id=?', owner, sourceId);
        await db.runAsync('INSERT INTO link_history VALUES(?,?,?)', sourceId, owner, sourceId);
        await db.runAsync('DELETE FROM link_intents WHERE source_id=?', sourceId);
        return profileHandle(sourceId, owner);
      }
      await mergeProfiles(db, sourceId, account.id);
      // A confirmed event or recipient stores its local ID for retries. Move it with the record,
      // keeping the operation even if the record no longer exists in the source file.
      await db.runAsync(
        `UPDATE operations SET profile_id=?1,
          payload=CASE WHEN kind IN ('event','recipient') AND state='confirmed' THEN (
            SELECT CAST(target_key AS TEXT) FROM profile_merge_ids
            WHERE source_id=?2 AND target_id=?1
              AND table_name=CASE kind WHEN 'event' THEN 'events' ELSE 'recipients' END
              AND source_key=CAST(operations.payload AS INTEGER)
          ) ELSE payload END
        WHERE profile_id=?2`,
        account.id,
        sourceId,
      );
      await db.runAsync('UPDATE profiles SET is_guest=0 WHERE id=?', sourceId);
      await db.runAsync('INSERT INTO link_history VALUES(?,?,?)', sourceId, owner, account.id);
      await db.runAsync('DELETE FROM link_intents WHERE source_id=?', sourceId);
      return profileHandle(account.id, owner);
    });
  } finally {
    await db.closeAsync();
  }
}

/** Hồ sơ Khách đã được gộp vào hồ sơ này khi đăng nhập, kèm bảng đổi ID người nhận cũ → mới. */
export async function linkedGuestProfiles(
  profile: LocalProfile,
): Promise<{ dbName: string; recipientIds: Record<string, string> }[]> {
  const targetId = idFromProfile(profile);
  const db = await registry();
  try {
    const sources = await db.getAllAsync<{ source_id: number }>(
      'SELECT source_id FROM link_history WHERE target_id=? AND source_id<>?',
      targetId,
      targetId,
    );
    if (sources.length === 0) return [];
    const hasMap = await db.getFirstAsync(
      "SELECT 1 FROM sqlite_master WHERE name='profile_merge_ids' AND type='table'",
    );
    const result: { dbName: string; recipientIds: Record<string, string> }[] = [];
    for (const { source_id: sourceId } of sources) {
      const rows = hasMap
        ? await db.getAllAsync<{ source_key: string; target_key: string }>(
            `SELECT CAST(source_key AS TEXT) AS source_key, CAST(target_key AS TEXT) AS target_key
             FROM profile_merge_ids WHERE source_id=? AND target_id=? AND table_name='recipients'`,
            sourceId,
            targetId,
          )
        : [];
      result.push({
        dbName: name(sourceId),
        recipientIds: Object.fromEntries(rows.map((row) => [row.source_key, row.target_key])),
      });
    }
    return result;
  } finally {
    await db.closeAsync();
  }
}

export function requireAccount(profile: LocalProfile) {
  if (!profile.serverUserId) throw new Error('Vui lòng đăng nhập để sử dụng tính năng này.');
}

export function readLocalAccountSettings(profile: LocalProfile): Promise<LocalAccountSettings> {
  return withActiveProfile(profile, readProfileSettings);
}

export function saveLocalAccountSettings(
  profile: LocalProfile,
  settings: Partial<LocalAccountSettings>,
): Promise<void> {
  return withActiveProfile(profile, (db) => writeProfileSettings(db, settings));
}

export async function exportLocalProfile(profile: LocalProfile) {
  requireAccount(profile);
  return withActiveProfile(profile, readProfileExport);
}

/** Profiles whose reminders may still be active on this installation. */
export async function listReminderProfiles(): Promise<LocalProfile[]> {
  const db = await registry();
  try {
    const rows = await db.getAllAsync<{ id: number; owner: string | null }>(`
      SELECT id, owner FROM profiles p
      WHERE (p.is_guest = 1 OR p.owner IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM profile_deletions d WHERE d.owner = p.owner)
    `);
    return rows.map(({ id, owner }) => profileHandle(id, owner));
  } finally {
    await db.closeAsync();
  }
}

// Lock the registry and profile together so linking cannot invalidate a handle mid-operation.
export async function withActiveProfile<T>(
  active: LocalProfile,
  work: (db: SQLite.SQLiteDatabase, profileId: number) => Promise<T>,
): Promise<T> {
  const id = idFromProfile(active);
  const db = await registry();
  try {
    return await tx(db, async () => {
      await assertActiveProfile(db, id, active);
      await initialize(id, active.serverUserId);
      await attach(db, id, 'profile');
      return work(db, id);
    });
  } finally {
    await db.closeAsync();
  }
}

/** Statements must write to the attached `profile` schema, in a single logical creation. */
export async function guardedCreate(
  input: GuardedWrite,
): Promise<'created' | 'already-created' | 'limit-reached'> {
  return (await guardedInsert(input)).status;
}

/** Trả đúng ID sự kiện của thao tác, kể cả khi thử lại sau khi giao dịch đã commit. */
export async function guardedCreateEvent(input: Omit<GuardedWrite, 'kind'>) {
  return guardedInsert({ ...input, kind: 'event' });
}

/** Trả đúng ID người nhận của thao tác, kể cả khi thử lại sau khi giao dịch đã commit. */
export async function guardedCreateRecipient(input: Omit<GuardedWrite, 'kind'>) {
  return guardedInsert({ ...input, kind: 'recipient' });
}

async function guardedInsert(input: GuardedWrite): Promise<{
  status: 'created' | 'already-created' | 'limit-reached';
  localId: string | null;
}> {
  if (!input.operationId.trim() || input.statements.length === 0) {
    throw new Error('An operation ID and statements are required');
  }
  const table = { recipient: 'recipients', event: 'events', idea: 'gifts' }[input.kind];
  if (
    !new RegExp(`^\\s*INSERT\\s+INTO\\s+profile\\.${table}\\s*\\(`, 'i').test(
      input.statements[0].sql,
    )
  ) {
    throw new Error('First insert must create the requested record');
  }
  return withActiveProfile(input.profile, async (db, id) => {
    const previous = await db.getFirstAsync<{
      kind: string;
      profile_id: number;
      payload: string | null;
    }>('SELECT kind, profile_id, payload FROM operations WHERE operation_id=?', input.operationId);
    if (previous) {
      if (previous.kind !== input.kind || previous.profile_id !== id) {
        throw new Error('Operation ID already used');
      }
      return { status: 'already-created', localId: previous.payload };
    }
    if (!input.profile.serverUserId) {
      if ((await reservedTrialUsage(db, input.kind)) >= LIMITS[input.kind]) {
        return { status: 'limit-reached', localId: null };
      }
    }
    const before = await db.getFirstAsync<{ count: number }>(
      `SELECT count(*) AS count FROM profile.${table}`,
    );
    const manualBefore =
      input.kind === 'idea'
        ? await db.getFirstAsync<{ count: number }>(
            "SELECT count(*) AS count FROM profile.gifts WHERE source='MANUAL'",
          )
        : null;
    let localId: string | null = null;
    for (const [index, statement] of input.statements.entries()) {
      if (!/^\s*INSERT\s+INTO\s+profile\./i.test(statement.sql)) {
        throw new Error('Only profile inserts are supported');
      }
      await db.runAsync(statement.sql, ...(statement.params ?? []));
      if (index === 0 && (input.kind === 'event' || input.kind === 'recipient')) {
        const inserted = await db.getFirstAsync<{ id: string }>(
          'SELECT CAST(last_insert_rowid() AS TEXT) AS id',
        );
        localId = inserted?.id ?? null;
      }
    }
    const after = await db.getFirstAsync<{ count: number }>(
      `SELECT count(*) AS count FROM profile.${table}`,
    );
    if ((after?.count ?? 0) !== (before?.count ?? 0) + 1) {
      throw new Error('A creation must add exactly one record');
    }
    if (input.kind === 'idea') {
      const manualAfter = await db.getFirstAsync<{ count: number }>(
        "SELECT count(*) AS count FROM profile.gifts WHERE source='MANUAL'",
      );
      if ((manualAfter?.count ?? 0) !== (manualBefore?.count ?? 0) + 1) {
        throw new Error('Trial ideas must be manual');
      }
    }
    await db.runAsync(
      'INSERT INTO operations(operation_id,kind,profile_id,state,charged,payload) VALUES(?,?,?,?,?,?)',
      input.operationId,
      input.kind,
      id,
      'confirmed',
      input.profile.serverUserId ? 0 : 1,
      localId,
    );
    return { status: 'created', localId };
  });
}

export async function getTrialUsage(): Promise<Record<TrialKind, number>> {
  const db = await registry();
  try {
    const rows = await db.getAllAsync<{ kind: TrialKind; count: number }>(
      `SELECT kind, sum(usage) AS count FROM (
         SELECT kind, count(*) AS usage FROM operations WHERE charged=1 AND state='confirmed' GROUP BY kind
         UNION ALL SELECT kind, usage FROM deleted_profile_trial_usage
       ) GROUP BY kind`,
    );
    const usage: Record<TrialKind, number> = { recipient: 0, event: 0, reminder: 0, idea: 0 };
    for (const row of rows) usage[row.kind] = row.count;
    return usage;
  } finally {
    await db.closeAsync();
  }
}

async function reservedTrialUsage(db: SQLite.SQLiteDatabase, kind: TrialKind): Promise<number> {
  const row = await db.getFirstAsync<{ count: number }>(
    `SELECT (SELECT count(*) FROM operations WHERE kind=?1 AND charged=1)
          + coalesce((SELECT usage FROM deleted_profile_trial_usage WHERE kind=?1), 0) AS count`,
    kind,
  );
  return row?.count ?? 0;
}

async function releasePendingReminder(
  db: SQLite.SQLiteDatabase,
  operationId: string,
  payload: string | null,
  scheduler: ReminderScheduler,
): Promise<boolean> {
  return tx(db, async () => {
    const row = await db.getFirstAsync(
      "SELECT 1 FROM operations WHERE operation_id=? AND kind='reminder' AND state='pending' AND payload IS ?",
      operationId,
      payload,
    );
    if (!row) return true;
    if (!(await scheduler.cancelScheduled(operationId))) return false;
    await db.runAsync('DELETE FROM operations WHERE operation_id=?', operationId);
    return true;
  });
}

/** Schedule with an idempotent adapter. An ambiguous OS result remains pending for retry. */
export function scheduleReminder(input: ReminderWrite, scheduler: ReminderScheduler) {
  return writeReminder(input, scheduler, false);
}

export class PendingReminderConflictError extends Error {}

async function writeReminder(
  input: ReminderWrite,
  scheduler: ReminderScheduler,
  onlyPending: boolean,
): Promise<'created' | 'already-created' | 'limit-reached' | 'rejected'> {
  if (!input.operationId.trim() || input.statements.length === 0) {
    throw new Error('Missing reminder operation');
  }
  if (
    !/^\s*INSERT\s+INTO\s+profile\.reminder_rules\s*\(/i.test(input.statements[0].sql) ||
    input.statements.some((statement) => !/^\s*INSERT\s+INTO\s+profile\./i.test(statement.sql))
  ) {
    throw new Error('Reminder statements must create a rule in the profile');
  }
  const payload = JSON.stringify({
    statements: input.statements,
    request: input.request,
    existingRuleId: input.existingRuleId,
  });
  const id = idFromProfile(input.profile);
  const db = await registry();
  try {
    const state = await tx(db, async () => {
      const profile = await assertActiveProfile(db, id, input.profile);
      await initialize(id, input.profile.serverUserId);
      await attach(db, id, 'profile');
      const previous = await db.getFirstAsync<{
        kind: string;
        profile_id: number;
        state: string;
        payload: string;
      }>(
        'SELECT kind,profile_id,state,payload FROM operations WHERE operation_id=?',
        input.operationId,
      );
      if (previous) {
        if (previous.kind !== 'reminder' || previous.profile_id !== id) {
          throw new Error('Operation ID already used');
        }
        if (previous.payload !== payload) {
          if (previous.state === 'pending') {
            throw new PendingReminderConflictError('A previous reminder schedule is still pending');
          }
          throw new Error('Operation ID already used');
        }
        return previous.state;
      }
      if (onlyPending) return 'rejected';
      if (!profile.owner && (await reservedTrialUsage(db, 'reminder')) >= LIMITS.reminder) {
        return 'limit-reached';
      }
      await db.runAsync(
        'INSERT INTO operations(operation_id,kind,profile_id,state,charged,payload) VALUES(?,?,?,?,?,?)',
        input.operationId,
        'reminder',
        id,
        'pending',
        profile.owner ? 0 : 1,
        payload,
      );
      return 'pending';
    });
    if (state === 'confirmed') return 'already-created';
    if (state === 'limit-reached') return 'limit-reached';
    if (state === 'rejected') return 'rejected';
    let isAccepted = false;
    try {
      return await tx(db, async () => {
        await assertActiveProfile(db, id, input.profile);
        const current = await db.getFirstAsync<{ state: string }>(
          'SELECT state FROM operations WHERE operation_id=? AND payload=?',
          input.operationId,
          payload,
        );
        if (!current) return 'rejected';
        if (current.state === 'confirmed') return 'already-created';
        isAccepted = await scheduler.ensureScheduled(input.operationId, input.request);
        if (!isAccepted) {
          await db.runAsync('DELETE FROM operations WHERE operation_id=?', input.operationId);
          return 'rejected';
        }
        const before = await db.getFirstAsync<{ count: number }>(
          'SELECT count(*) AS count FROM profile.reminder_rules',
        );
        if (input.existingRuleId) {
          const unconfirmed = await db.getFirstAsync(
            `SELECT 1 FROM profile.reminder_rules r WHERE r.local_id = ?
             AND NOT EXISTS (SELECT 1 FROM profile.notification_schedules s
               WHERE s.event_id = r.event_id AND s.days_before = r.days_before)`,
            input.existingRuleId,
          );
          if (!unconfirmed) throw new Error('Reminder rule is already scheduled or missing');
        }
        for (const statement of input.statements) {
          await db.runAsync(statement.sql, ...(statement.params ?? []));
        }
        const after = await db.getFirstAsync<{ count: number }>(
          'SELECT count(*) AS count FROM profile.reminder_rules',
        );
        const added = input.existingRuleId ? 0 : 1;
        if ((after?.count ?? 0) !== (before?.count ?? 0) + added) {
          throw new Error('A reminder must create one rule or activate an existing rule');
        }
        const violations = await db.getAllAsync('PRAGMA profile.foreign_key_check');
        if (violations.length) throw new Error('Reminder has invalid foreign keys');
        await db.runAsync(
          "UPDATE operations SET state='confirmed' WHERE operation_id=?",
          input.operationId,
        );
        return 'created';
      });
    } catch (error) {
      if (isAccepted && !onlyPending) {
        await releasePendingReminder(db, input.operationId, payload, scheduler);
      }
      throw error;
    }
  } finally {
    await db.closeAsync();
  }
}

/** Retry each unresolved schedule and release a failed reservation after OS cancellation. */
export async function reconcileReminders(scheduler: ReminderScheduler): Promise<void> {
  const db = await registry();
  try {
    const rows = await db.getAllAsync<{
      operation_id: string;
      profile_id: number;
      owner: string | null;
      payload: string | null;
    }>(
      `SELECT o.operation_id,o.profile_id,p.owner,o.payload FROM operations o
       JOIN profiles p ON p.id=o.profile_id
       WHERE o.kind='reminder' AND o.state='pending'
         AND NOT EXISTS (SELECT 1 FROM profile_deletions d WHERE d.owner=p.owner)`,
    );
    const unresolved: unknown[] = [];
    for (const row of rows) {
      try {
        const profile = profileHandle(row.profile_id, row.owner);
        const settings = await readLocalAccountSettings(profile);

        if (!settings.remindersEnabled) {
          const didRelease = await releasePendingReminder(
            db,
            row.operation_id,
            row.payload,
            scheduler,
          );

          if (!didRelease) {
            unresolved.push(new Error('Reminder cancellation is still pending'));
          }

          continue;
        }

        if (!row.payload) throw new Error('Missing saved reminder operation');

        const saved: Pick<ReminderWrite, 'statements' | 'request' | 'existingRuleId'> = JSON.parse(
          row.payload,
        );

        await writeReminder(
          {
            profile,
            operationId: row.operation_id,
            ...saved,
          },
          scheduler,
          true,
        );
      } catch (error) {
        if (error instanceof MissingLocalProfileError) {
          unresolved.push(error);
          continue;
        }
        const didRelease = await releasePendingReminder(
          db,
          row.operation_id,
          row.payload,
          scheduler,
        ).catch(() => false);
        if (!didRelease) unresolved.push(error);
      }
    }
    if (unresolved.length) throw new AggregateError(unresolved, 'Unresolved reminder schedules');
  } finally {
    await db.closeAsync();
  }
}

interface DeletionPlan {
  profileIds: number[];
  notificationIds: string[];
}

const runningDeletions = new Map<string, Promise<void>>();
const retiredProfileFiles = new Set<string>();
type DeletionScheduler = Pick<ReminderScheduler, 'cancelScheduled' | 'listProfileSchedules'>;

export function isRetiredProfileFile(dbName: string): boolean {
  return retiredProfileFiles.has(dbName);
}

async function profileNotificationIds(id: number, owner: string | null): Promise<string[]> {
  // Expo Go có thể báo File.exists=false ngay cả khi SQLite vẫn đọc được hồ sơ.
  const db = await SQLite.openDatabaseAsync(name(id), { useNewConnection: true });
  try {
    // Mở file đã mất sẽ tạo một DB rỗng. Chỉ bỏ qua kiểm tra chủ khi DB trống.
    if (!(await db.getFirstAsync('SELECT 1 FROM sqlite_master LIMIT 1'))) return [];
    const metadata = await db.getFirstAsync<{ server_user_id: string | null }>(
      'SELECT server_user_id FROM local_profile WHERE slot=1',
    );
    if (!metadata || metadata.server_user_id !== ownerId(owner)) {
      throw new Error('Profile owner does not match registry');
    }
    const columns = await db.getAllAsync<{ name: string }>(
      'PRAGMA table_info(notification_schedules)',
    );
    const pendingSnoozes = columns.some((column) => column.name === 'pending_snooze_id')
      ? 'UNION SELECT pending_snooze_id FROM notification_schedules WHERE pending_snooze_id IS NOT NULL'
      : '';
    const rows = await db.getAllAsync<{ id: string }>(
      `SELECT local_notification_id AS id FROM notification_schedules
       WHERE local_notification_id IS NOT NULL ${pendingSnoozes}`,
    );
    return rows.map(({ id }) => id);
  } finally {
    await db.closeAsync();
  }
}

async function planProfileDeletion(
  db: SQLite.SQLiteDatabase,
  owner: string,
): Promise<DeletionPlan> {
  return tx(db, async () => {
    const previous = await db.getFirstAsync<{ plan: string }>(
      'SELECT plan FROM profile_deletions WHERE owner=?',
      owner,
    );
    if (previous) return JSON.parse(previous.plan) as DeletionPlan;
    const profiles = await db.getAllAsync<{ id: number; owner: string | null }>(
      `SELECT id, owner FROM profiles WHERE owner=?1 AND is_guest=0
       UNION
       SELECT p.id, p.owner FROM link_history l
       JOIN profiles p ON p.id=l.source_id
       JOIN profiles target ON target.id=l.target_id AND target.owner=l.owner
       WHERE l.owner=?1 AND p.owner IS NULL AND p.is_guest=0`,
      owner,
    );
    const notificationIds = new Set<string>();
    for (const profile of profiles) {
      const ids = await profileNotificationIds(profile.id, profile.owner);
      for (const id of ids) notificationIds.add(id);
      const operations = await db.getAllAsync<{ id: string }>(
        "SELECT operation_id AS id FROM operations WHERE profile_id=? AND kind='reminder'",
        profile.id,
      );
      for (const { id } of operations) notificationIds.add(id);
    }
    const plan = {
      profileIds: profiles.map(({ id }) => id),
      notificationIds: [...notificationIds],
    };
    await db.runAsync('INSERT INTO profile_deletions VALUES(?,?)', owner, JSON.stringify(plan));
    return plan;
  });
}

async function finishProfileDeletion(db: SQLite.SQLiteDatabase, owner: string, plan: DeletionPlan) {
  await tx(db, async () => {
    await db.execAsync('PRAGMA secure_delete=ON');
    await db.runAsync('DELETE FROM link_intents WHERE owner=?', owner);
    await db.runAsync('DELETE FROM link_history WHERE owner=?', owner);
    const hasMergeIds = await db.getFirstAsync(
      "SELECT 1 FROM sqlite_master WHERE name='profile_merge_ids' AND type='table'",
    );
    for (const id of plan.profileIds) {
      if (hasMergeIds) {
        await db.runAsync('DELETE FROM profile_merge_ids WHERE source_id=?1 OR target_id=?1', id);
      }
      await db.runAsync(
        `INSERT INTO deleted_profile_trial_usage(kind,usage)
         SELECT kind,count(*) FROM operations
         WHERE profile_id=? AND charged=1 AND state='confirmed' GROUP BY kind
         ON CONFLICT(kind) DO UPDATE SET usage=usage+excluded.usage`,
        id,
      );
      await db.runAsync('DELETE FROM operations WHERE profile_id=?', id);
      await db.runAsync('DELETE FROM profiles WHERE id=?', id);
    }
    await db.runAsync('DELETE FROM profile_deletions WHERE owner=?', owner);
  });
}

async function removeAccountFiles(owner: string, scheduler: DeletionScheduler) {
  const db = await registry();
  try {
    const plan = await planProfileDeletion(db, owner);
    const dbNames = plan.profileIds.map(name);
    for (const dbName of dbNames) retiredProfileFiles.add(dbName);
    const pending = dbNames.length ? await scheduler.listProfileSchedules?.(dbNames) : [];
    const identifiers = new Set([...plan.notificationIds, ...(pending ?? [])]);
    // Persist the manifest before contacting the OS so retries need no deleted profile files.
    const results = await Promise.allSettled(
      [...identifiers].map((id) => scheduler.cancelScheduled(id)),
    );
    if (results.some((result) => result.status === 'rejected' || !result.value)) {
      throw new Error('Reminder cancellation is pending');
    }
    for (const dbName of dbNames) {
      // expo-sqlite xóa cả journal, WAL và SHM. Lần chạy trước có thể đã xóa một số file.
      try {
        await SQLite.deleteDatabaseAsync(dbName);
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ERR_DATABASE_NOT_FOUND') {
          continue;
        }
        throw error;
      }
    }
    // Nháp onboarding của các hồ sơ vừa xóa nằm ngoài SQLite, phải dọn trước khi báo đã xóa xong.
    await clearOnboardingDraftsFor(dbNames);
    await finishProfileDeletion(db, owner, plan);
  } finally {
    await db.closeAsync();
  }
}

/** Called only after the server confirms deletion. Retrying is safe after an interruption. */
export function deleteLocalAccountProfile(
  owner: string,
  scheduler: DeletionScheduler,
): Promise<void> {
  validOwner(owner.split(':')[0]);
  if (owner.includes(':') && !/^[1-9]\d{0,18}:(?:[0-9a-f]{64}|oauth)$/.test(owner)) {
    throw new Error('Invalid profile owner');
  }
  const running = runningDeletions.get(owner);
  if (running) return running;
  const cleanup = removeAccountFiles(owner, scheduler).finally(() => {
    runningDeletions.delete(owner);
  });
  runningDeletions.set(owner, cleanup);
  return cleanup;
}
