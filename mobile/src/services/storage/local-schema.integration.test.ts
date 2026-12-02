/** @jest-environment node */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as mockJoin } from 'node:path';
import { DatabaseSync as MockDatabaseSync } from 'node:sqlite';

import {
  createRecipient,
  deleteRecipient,
  getRecipientDetail,
  listRecipientItems,
  RecipientBirthConfirmationError,
  updateRecipient,
} from '@/features/recipients/api/recipients.api';
import { filterRecipients } from '@/features/recipients/store/recipients.store';
import type { RecipientFormValues } from '@/features/recipients/types/recipients.types';

import {
  LOCAL_MIGRATION_PREPARE_V1,
  LOCAL_MIGRATION_RESTORE_V2,
  LOCAL_MIGRATION_V3,
  LOCAL_SCHEMA,
  LOCAL_SCHEMA_V2,
  LOCAL_SCHEMA_VERSION,
} from './local-schema';
import {
  getTrialUsage,
  linkGuestProfile,
  openAccountProfile,
  openGuestProfile,
} from './local-storage';

const mockDirectory = mkdtempSync(mockJoin(tmpdir(), 'giftmate-upgrade-'));
type SqlValue = string | number | null;
const mockFlatten = (params: (SqlValue | SqlValue[])[]): SqlValue[] => params.flat();

jest.mock('expo-sqlite', () => ({
  get defaultDatabaseDirectory() {
    return mockDirectory;
  },
  openDatabaseAsync: async (name: string) => {
    const db = new MockDatabaseSync(mockJoin(mockDirectory, name));
    return {
      execAsync: async (sql: string) => db.exec(sql),
      runAsync: async (sql: string, ...params: (SqlValue | SqlValue[])[]) => {
        const statement = db.prepare(sql);
        statement.setReadBigInts(true);
        const result = statement.run(...mockFlatten(params));
        return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
      },
      getFirstAsync: async (sql: string, ...params: (SqlValue | SqlValue[])[]) =>
        db.prepare(sql).get(...mockFlatten(params)) ?? null,
      getAllAsync: async (sql: string, ...params: (SqlValue | SqlValue[])[]) =>
        db.prepare(sql).all(...mockFlatten(params)),
      closeAsync: async () => db.close(),
    };
  },
}));

beforeEach(() => {
  for (const file of readdirSync(mockDirectory)) {
    rmSync(mockJoin(mockDirectory, file), { force: true });
  }
});
afterAll(() => rmSync(mockDirectory, { recursive: true, force: true }));

const setupDir = mockJoin(__dirname, '../../../../backend/src/main/resources/db/setup');
const v1 = readFileSync(mockJoin(__dirname, '__fixtures__/schema-v1.sql'), 'utf8');
const uid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const largeId = '9007199254740993';
const validRecipient: RecipientFormValues = {
  name: 'Linh',
  relationship: null,
  ageGroup: null,
  birthDay: '20',
  birthMonth: '12',
  birthYear: '2000',
  likes: [],
  avoids: [],
  notes: '',
};

function registerProfile(owner: string | null = null) {
  const registry = new MockDatabaseSync(mockJoin(mockDirectory, 'giftmate-installation.db'));
  registry.exec(
    'CREATE TABLE profiles (id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT UNIQUE, is_guest INTEGER NOT NULL DEFAULT 0)',
  );
  registry
    .prepare('INSERT INTO profiles(id,owner,is_guest) VALUES(1,?,?)')
    .run(owner, owner ? 0 : 1);
  registry.close();
}

function seedV1(db: MockDatabaseSync) {
  db.exec(v1);
  db.exec(`PRAGMA foreign_keys=ON; BEGIN;
    INSERT INTO recipients(local_id,name,relationship) VALUES ('${uid(1)}','Ada','FRIEND');
    INSERT INTO events(local_id,anchor_recipient_id,title,event_type,original_day,original_month) VALUES ('${uid(1)}','${uid(1)}','Birthday','BIRTHDAY',1,1);
    INSERT INTO event_recipients(event_id,recipient_id) VALUES ('${uid(1)}','${uid(1)}');
    INSERT INTO event_occurrences(local_id,event_id,anchor_recipient_id,local_date) VALUES ('${uid(2)}','${uid(1)}','${uid(1)}','2027-01-01');
    INSERT INTO occurrence_recipients(occurrence_id,recipient_id) VALUES ('${uid(2)}','${uid(1)}');
    INSERT INTO reminder_rules(local_id,event_id,days_before) VALUES ('${uid(3)}','${uid(1)}',1);
    INSERT INTO notification_schedules(occurrence_id,days_before,event_id,scheduled_at,local_notification_id,status) VALUES ('${uid(2)}',1,'${uid(1)}','2026-12-31T09:00:00Z','os-123','SCHEDULED');
    INSERT INTO gifts(local_id,recipient_id,name) VALUES ('${uid(4)}','${uid(1)}','Gift'); COMMIT;`);
}

function canonicalSql(file: string) {
  return readFileSync(mockJoin(setupDir, file), 'utf8').replace(/\r\n/g, '\n');
}

function seedV2(db: MockDatabaseSync) {
  db.exec(LOCAL_SCHEMA_V2);
  db.exec(`BEGIN;
    INSERT INTO recipients(local_id,name,relationship,birth_day,birth_month)
      VALUES (9007199254740993,'Linh','FRIEND',20,12);
    INSERT INTO recipients(local_id,name,relationship) VALUES (9007199254740995,'Removed','OTHER');
    DELETE FROM recipients WHERE local_id = 9007199254740995;
    INSERT INTO recipient_preferences(recipient_id,category,value,polarity)
      VALUES (9007199254740993,'general','Sách','LIKE');
    INSERT INTO events(local_id,anchor_recipient_id,title,event_type,original_day,original_month)
      VALUES (1,9007199254740993,'Sinh nhật','BIRTHDAY',20,12);
    INSERT INTO event_recipients(event_id,recipient_id) VALUES (1,9007199254740993);
    INSERT INTO event_occurrences(local_id,event_id,anchor_recipient_id,local_date)
      VALUES (1,1,9007199254740993,'2027-12-20');
    INSERT INTO occurrence_recipients(occurrence_id,recipient_id) VALUES (1,9007199254740993);
    INSERT INTO reminder_rules(local_id,event_id,days_before) VALUES (1,1,7);
    INSERT INTO notification_schedules(event_id,occurrence_id,days_before,scheduled_at,local_notification_id,status)
      VALUES (1,1,7,'2027-12-13T02:00:00Z','os-456','SCHEDULED');
    INSERT INTO gifts(local_id,recipient_id,occurrence_id,name,status,purchased_on)
      VALUES (1,9007199254740993,1,'Sách','PURCHASED','2027-12-12');
    INSERT INTO expenses(local_id,gift_id,occurrence_id,expense_type,amount_x100,occurred_at)
      VALUES (1,1,1,'GIFT',32000000,'2027-12-12');
    COMMIT;`);
}

test('bundled SQL exactly matches canonical scripts', () => {
  expect(LOCAL_SCHEMA).toBe(canonicalSql('03-local.sql'));
  expect(LOCAL_MIGRATION_PREPARE_V1).toBe(canonicalSql('05-chuan-bi-v1.sql'));
  expect(LOCAL_MIGRATION_RESTORE_V2).toBe(canonicalSql('06-khoi-phuc-v2.sql'));
  expect(LOCAL_SCHEMA_V2).toBe(canonicalSql('07-schema-v2.sql'));
  expect(LOCAL_MIGRATION_V3).toBe(canonicalSql('08-nang-cap-v3.sql'));
});

test('profile open upgrades a populated UUID file and preserves relationships and OS schedule', async () => {
  const path = mockJoin(mockDirectory, 'giftmate-profile-1.db');
  const old = new MockDatabaseSync(path);
  seedV1(old);
  old.exec("UPDATE local_profile SET server_user_id='9007199254740993'");
  old.close();
  registerProfile('9007199254740993');
  await openAccountProfile('9007199254740993');
  const db = new MockDatabaseSync(path);
  expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: LOCAL_SCHEMA_VERSION });
  expect(db.prepare('SELECT server_user_id FROM local_profile').get()).toEqual({
    server_user_id: '9007199254740993',
  });
  expect(
    db
      .prepare(
        `SELECT r.name,g.name AS gift,e.title,n.local_notification_id
    FROM recipients r JOIN gifts g ON g.recipient_id=r.local_id
    JOIN event_recipients er ON er.recipient_id=r.local_id JOIN events e ON e.local_id=er.event_id
    JOIN notification_schedules n ON n.event_id=e.local_id`,
      )
      .get(),
  ).toEqual({ name: 'Ada', gift: 'Gift', title: 'Birthday', local_notification_id: 'os-123' });
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  db.close();
});

test('interrupted upgrade rolls back and can be retried', async () => {
  const path = mockJoin(mockDirectory, 'giftmate-profile-1.db');
  const db = new MockDatabaseSync(path);
  seedV1(db);
  registerProfile();
  db.exec(LOCAL_MIGRATION_PREPARE_V1);
  db.exec(LOCAL_SCHEMA_V2);
  db.close();
  const reopened = new MockDatabaseSync(path);
  expect(reopened.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 });
  expect(reopened.prepare('SELECT local_id FROM recipients').get()).toEqual({ local_id: uid(1) });
  reopened.close();
  await openGuestProfile();
  const upgraded = new MockDatabaseSync(path);
  expect(upgraded.prepare('PRAGMA user_version').get()).toEqual({
    user_version: LOCAL_SCHEMA_VERSION,
  });
  expect(upgraded.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  upgraded.close();
});

test('new and upgraded files have the same schema and preserve 64-bit IDs', async () => {
  const path = mockJoin(mockDirectory, 'giftmate-profile-1.db');
  const old = new MockDatabaseSync(path);
  seedV1(old);
  old.close();
  registerProfile();
  await openGuestProfile();
  const upgraded = new MockDatabaseSync(path);
  const fresh = new MockDatabaseSync(':memory:');
  fresh.exec(LOCAL_SCHEMA);
  const schema = (db: MockDatabaseSync) =>
    db
      .prepare(
        "SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' AND name <> 'legacy_sync_outbox_v1' ORDER BY type,name",
      )
      .all()
      .map((row) => ({ ...row, sql: String(row.sql).replace(/\s+/g, ' ') }));
  expect(schema(upgraded)).toEqual(schema(fresh));
  fresh.exec(
    "INSERT INTO recipients(local_id,name,relationship) VALUES (9007199254740993,'Large','FRIEND')",
  );
  expect(fresh.prepare('SELECT CAST(local_id AS TEXT) AS id FROM recipients').get()).toEqual({
    id: '9007199254740993',
  });
  upgraded.close();
  fresh.close();
});

test('a failed upgrade leaves the original file intact for a later retry', async () => {
  const path = mockJoin(mockDirectory, 'giftmate-profile-1.db');
  const db = new MockDatabaseSync(path);
  seedV1(db);
  registerProfile();
  db.exec(`PRAGMA foreign_keys=OFF; DELETE FROM recipients WHERE local_id='${uid(1)}'`);
  db.close();
  await expect(openGuestProfile()).rejects.toThrow();
  const failed = new MockDatabaseSync(path);
  expect(failed.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 });
  expect(failed.prepare('SELECT local_id FROM events').get()).toEqual({ local_id: uid(1) });
  failed.exec(
    `INSERT INTO recipients(local_id,name,relationship) VALUES ('${uid(1)}','Ada','FRIEND')`,
  );
  failed.close();
  await openGuestProfile();
  const upgraded = new MockDatabaseSync(path);
  expect(upgraded.prepare('PRAGMA user_version').get()).toEqual({
    user_version: LOCAL_SCHEMA_VERSION,
  });
  expect(upgraded.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  upgraded.close();
});

test('skips an orphan and refuses mismatched profile files without modifying them', async () => {
  const path = mockJoin(mockDirectory, 'giftmate-profile-1.db');
  const db = new MockDatabaseSync(path);
  seedV1(db);
  db.close();
  const guest = await openGuestProfile();
  expect(guest.dbName).toBe('giftmate-profile-2.db');
  expect(await openGuestProfile()).toEqual(guest);
  const registry = new MockDatabaseSync(mockJoin(mockDirectory, 'giftmate-installation.db'));
  registry.exec("INSERT INTO profiles(id,owner,is_guest) VALUES(1,'123',0)");
  registry.close();
  await expect(openAccountProfile('123')).rejects.toThrow('owner does not match');
  const unchanged = new MockDatabaseSync(path);
  expect(unchanged.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 });
  expect(unchanged.prepare('SELECT local_id FROM recipients').get()).toEqual({ local_id: uid(1) });
  unchanged.close();
});

test('an interrupted v2 upgrade retries with the whole linked graph and partial birthday intact', async () => {
  const path = mockJoin(mockDirectory, 'giftmate-profile-1.db');
  const db = new MockDatabaseSync(path);
  seedV2(db);
  db.exec(LOCAL_MIGRATION_V3.split('ALTER TABLE notification_schedules')[0]);
  db.close();
  const interrupted = new MockDatabaseSync(path);
  expect(interrupted.prepare('PRAGMA user_version').get()).toEqual({ user_version: 2 });
  expect(
    interrupted
      .prepare("SELECT name FROM sqlite_schema WHERE name = 'recipient_occupations'")
      .get(),
  ).toBeUndefined();
  interrupted.close();
  registerProfile();

  const profile = await openGuestProfile();
  expect(await getRecipientDetail(profile, largeId)).toMatchObject({
    id: largeId,
    birthDay: 20,
    birthMonth: 12,
    birthYear: null,
    age: null,
    likes: ['Sách'],
  });
  await updateRecipient(profile, largeId, { ...validRecipient, name: 'Linh mới', likes: ['Sách'] });
  await expect(deleteRecipient(profile, largeId)).rejects.toMatchObject({
    impact: { eventCount: 1 },
  });
  const upgraded = new MockDatabaseSync(path);
  expect(upgraded.prepare('PRAGMA user_version').get()).toEqual({
    user_version: LOCAL_SCHEMA_VERSION,
  });
  expect(upgraded.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  expect(
    upgraded
      .prepare("SELECT CAST(seq AS TEXT) AS id FROM sqlite_sequence WHERE name = 'recipients'")
      .get(),
  ).toEqual({ id: '9007199254740995' });
  expect(
    upgraded
      .prepare(
        `
    SELECT CAST(r.local_id AS TEXT) AS id, r.name, r.birth_year,
           n.local_notification_id, n.pending_snooze_id, x.amount_x100
    FROM recipients r JOIN events e ON e.anchor_recipient_id = r.local_id
    JOIN event_occurrences o ON o.event_id = e.local_id AND o.anchor_recipient_id = r.local_id
    JOIN notification_schedules n ON n.occurrence_id = o.local_id
    JOIN gifts g ON g.occurrence_id = o.local_id AND g.recipient_id = r.local_id
    JOIN expenses x ON x.gift_id = g.local_id`,
      )
      .all(),
  ).toEqual([
    {
      id: largeId,
      name: 'Linh mới',
      birth_year: 2000,
      local_notification_id: 'os-456',
      pending_snooze_id: null,
      amount_x100: 32000000,
    },
  ]);
  upgraded.close();
});

test('recipient validation precedes trial charges and confirmed edits survive reopen', async () => {
  const guest = await openGuestProfile();
  for (const invalid of [{ name: '' }, { birthYear: '' }, { birthDay: '31', birthMonth: '2' }]) {
    await expect(createRecipient(guest, { ...validRecipient, ...invalid })).rejects.toThrow();
  }
  expect(await getTrialUsage()).toMatchObject({ recipient: 0 });
  expect(await listRecipientItems(guest)).toEqual([]);
  const original = {
    ...validRecipient,
    likes: ['Sách', 'Nhạc'],
    occupations: ['Kỹ sư', 'Giáo viên'],
  };
  await expect(createRecipient(guest, original, 'first')).resolves.toBe('created');
  await expect(createRecipient(guest, original, 'first')).resolves.toBe('created');
  await expect(
    createRecipient(guest, { ...validRecipient, name: 'An', relationship: 'FRIEND' }, 'second'),
  ).resolves.toBe('created');
  await expect(createRecipient(guest, validRecipient, 'third')).resolves.toBe('limit-reached');
  const edited = {
    ...original,
    gender: 'FEMALE' as const,
    birthDay: '21',
    likes: ['Truyện'],
    occupations: ['Hoạ sĩ'],
  };
  await expect(updateRecipient(guest, '1', edited)).rejects.toThrow(
    RecipientBirthConfirmationError,
  );
  await expect(updateRecipient(guest, '1', { ...edited, birthYear: '' })).rejects.toThrow();
  await updateRecipient(guest, '1', edited, { day: 20, month: 12, year: 2000 });
  expect(await getTrialUsage()).toMatchObject({ recipient: 2 });
  const account = await linkGuestProfile('100');
  const reopened = await openAccountProfile('100');
  expect(reopened).toEqual(account);
  expect(await getRecipientDetail(reopened, '1')).toMatchObject({
    id: '1',
    relationship: null,
    gender: 'FEMALE',
    birthDay: 21,
    likes: ['Truyện'],
    occupations: ['Hoạ sĩ'],
  });
  expect(filterRecipients(await listRecipientItems(reopened), 'linh', 'UNSPECIFIED')).toEqual([
    expect.objectContaining({ id: '1' }),
  ]);
  await expect(createRecipient(reopened, validRecipient, 'account-third')).resolves.toBe('created');
  expect(await listRecipientItems(await openGuestProfile())).toEqual([]);
});

test('merging profiles maps 64-bit recipient and occupation collisions together', async () => {
  const target = await linkGuestProfile('101');
  const source = await openGuestProfile();
  for (const [profile, name] of [
    [target, 'Existing'],
    [source, 'Imported'],
  ] as const) {
    const db = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
    db.prepare('INSERT INTO recipients(local_id,name,birth_day,birth_month) VALUES(?,?,20,12)').run(
      largeId,
      name,
    );
    db.prepare('INSERT INTO recipient_occupations(local_id,recipient_id,value) VALUES(?,?,?)').run(
      largeId,
      largeId,
      name,
    );
    db.prepare(
      "INSERT INTO recipient_preferences(local_id,recipient_id,category,value,polarity) VALUES(?,?,'general',?,'LIKE')",
    ).run(largeId, largeId, name);
    db.close();
  }
  await expect(linkGuestProfile('101', source)).resolves.toEqual(target);
  expect(await getRecipientDetail(target, largeId)).toMatchObject({
    name: 'Existing',
    occupations: ['Existing'],
    likes: ['Existing'],
  });
  expect(await getRecipientDetail(target, '1')).toMatchObject({
    name: 'Imported',
    occupations: ['Imported'],
    likes: ['Imported'],
    birthYear: null,
    age: null,
  });
  const db = new MockDatabaseSync(mockJoin(mockDirectory, target.dbName));
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  db.close();
});
