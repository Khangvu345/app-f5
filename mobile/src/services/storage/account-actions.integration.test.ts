/** @jest-environment node */
import { existsSync as mockExists, mkdtempSync, rmSync as mockRemove } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as mockJoin } from 'node:path';
import { DatabaseSync as MockDatabase } from 'node:sqlite';

import * as Sharing from 'expo-sharing';

import { notificationScheduler } from '@/features/notifications/api/notification.scheduler';
import { accountApi } from '@/services/api/account.api';
import { useAuthStore } from '@/store/auth.store';
import type { User } from '@/types/auth';
import type { LocalProfile, SqlValue } from '@/types/local-storage';
import { ApiError } from '@/utils/api-error';

import {
  hasPendingAccountDeletion,
  reconcileAccountDeletions,
  requestAccountDeletion,
  shareAccountExport,
} from './account-actions';
import { getTrialUsage, guardedCreate, linkGuestProfile, openGuestProfile } from './local-storage';

let mockDbDirectory: string;
const mockFileContents = new Map<string, string>();
let mockSecretByte = 0;

jest.mock('expo-crypto', () => ({
  getRandomBytesAsync: async () => new Uint8Array(32).fill(++mockSecretByte),
}));
jest.mock('expo-file-system', () => {
  class Directory {
    uri: string;
    constructor(...paths: string[]) {
      this.uri = paths.join('/');
    }
    create() {}
    get exists() {
      return [...mockFileContents.keys()].some((key) => key.startsWith(this.uri + '/'));
    }
    delete() {
      for (const key of mockFileContents.keys()) {
        if (key.startsWith(this.uri + '/')) mockFileContents.delete(key);
      }
    }
  }
  return {
    Directory,
    Paths: { cache: 'file:///cache' },
    File: class {
      uri: string;
      constructor(directory: Directory | string, name: string) {
        this.uri = (typeof directory === 'string' ? directory : directory.uri) + '/' + name;
      }
      async write(content: string) {
        mockFileContents.set(this.uri, content);
      }
      create() {}
      delete() {
        mockFileContents.delete(this.uri);
      }
      get exists() {
        return mockFileContents.has(this.uri) || mockExists(this.uri.replace(/^file:\/\//, ''));
      }
    },
  };
});
jest.mock('expo-sharing', () => ({
  isAvailableAsync: async () => true,
  shareAsync: jest.fn(),
}));
jest.mock('expo-sqlite', () => ({
  get defaultDatabaseDirectory() {
    return mockDbDirectory;
  },
  openDatabaseAsync: async (name: string) => {
    const db = new MockDatabase(mockJoin(mockDbDirectory, name));
    const args = (params: (SqlValue | SqlValue[])[]) => params.flat();
    return {
      execAsync: async (sql: string) => db.exec(sql),
      runAsync: async (sql: string, ...params: (SqlValue | SqlValue[])[]) => {
        const { changes, lastInsertRowid } = db.prepare(sql).run(...args(params));
        return { changes, lastInsertRowId: lastInsertRowid };
      },
      getFirstAsync: async (sql: string, ...params: (SqlValue | SqlValue[])[]) =>
        db.prepare(sql).get(...args(params)) ?? null,
      getAllAsync: async (sql: string, ...params: (SqlValue | SqlValue[])[]) =>
        db.prepare(sql).all(...args(params)),
      closeAsync: async () => db.close(),
    };
  },
  deleteDatabaseAsync: async (name: string) => mockRemove(mockJoin(mockDbDirectory, name)),
}));
jest.mock('@/services/api/account.api', () => ({
  accountApi: {
    exportAccount: jest.fn(),
    deleteAccount: jest.fn(),
    deletionCompleted: jest.fn(),
  },
}));
jest.mock('@/store/auth.store', () => ({ useAuthStore: { getState: jest.fn() } }));
jest.mock('@/features/notifications/api/notification.scheduler', () => ({
  notificationScheduler: { cancelScheduled: jest.fn() },
}));

const id = '9007199254740993';
const makeUser = (id: string): User => ({
  id,
  email: 'qa@example.test',
  displayName: 'QA',
  planType: 'FREE',
  canDeleteWithPassword: true,
});

function seedProfile(profile: LocalProfile, suffix: string) {
  const db = new MockDatabase(mockJoin(mockDbDirectory, profile.dbName));
  const serverId = profile.serverUserId ? `'${id}'` : 'NULL';
  try {
    db.exec(`BEGIN;
      INSERT INTO events(local_id,anchor_recipient_id,title,event_type,original_day,original_month)
           VALUES(${id},${id},'Event ${suffix}','BIRTHDAY',20,12);
      INSERT INTO event_recipients(event_id,recipient_id) VALUES(${id},${id});
      INSERT INTO event_occurrences(local_id,event_id,anchor_recipient_id,local_date)
           VALUES(${id},${id},${id},'2026-12-20');
      INSERT INTO occurrence_recipients VALUES(${id},${id});
      INSERT INTO reminder_rules(event_id,days_before) VALUES(${id},0);
      INSERT INTO notification_schedules
         (occurrence_id,days_before,event_id,scheduled_at,local_notification_id,status,pending_snooze_id,pending_snooze_at)
         VALUES(${id},0,${id},'2026-12-20T09:00','schedule-${suffix}','SCHEDULED','snooze-${suffix}','2026-12-20T10:00');
      INSERT INTO gifts (local_id,server_id,recipient_id,occurrence_id,name,source,status,estimated_amount_x100)
           VALUES(${id},${serverId},${id},${id},'Gift ${suffix}','MANUAL','IDEA',${id});
      COMMIT;`);
    if (profile.serverUserId) {
      db.exec(
        "INSERT INTO app_settings_local (key,value) VALUES ('currency','VND'),('refreshToken','secret')",
      );
    }
  } finally {
    db.close();
  }
}

async function createProfile(owner: string, label: string) {
  const guest = await openGuestProfile();
  await guardedCreate({
    operationId: 'recipient-' + label,
    kind: 'recipient',
    profile: guest,
    statements: [
      {
        sql: `INSERT INTO profile.recipients(local_id,name,birth_day,birth_month,birth_year)
          VALUES(${id},?,1,1,2000)`,
        params: [label],
      },
    ],
  });
  const profile = await linkGuestProfile(owner, guest);
  seedProfile(profile, label);
  return profile;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockFileContents.clear();
  mockDbDirectory = mkdtempSync(mockJoin(tmpdir(), 'giftmate-account-'));
});
afterEach(() => mockRemove(mockDbDirectory, { recursive: true, force: true }));

test('export isolates two profiles and a recovered deletion retains the other data and guest quota', async () => {
  const profileA = await createProfile(id, 'A');
  const profileB = await createProfile('22', 'B');
  const userA = makeUser(id);
  const userB = makeUser('22');
  const clearSession = jest.fn(async () => {});
  function signIn(user: User, profile: LocalProfile) {
    jest.mocked(useAuthStore.getState).mockReturnValue({
      user,
      profile,
      clearSession,
    } as unknown as ReturnType<typeof useAuthStore.getState>);
    jest.mocked(accountApi.exportAccount).mockResolvedValue({
      user: Object.assign({ role: 'USER' as const, status: 'ACTIVE' as const }, user, {
        token: 'secret',
      }),
      settings: { displayName: user.displayName, planType: user.planType },
      exportedAt: '2026-12-01T00:00:00Z',
    });
  }
  signIn(userA, profileA);
  await shareAccountExport(profileA);
  signIn(userB, profileB);
  await shareAccountExport(profileB);
  expect(Sharing.shareAsync).toHaveBeenCalledWith(
    `file:///cache/giftmate-exports/${id}/GiftMate.json`,
    expect.objectContaining({ mimeType: 'application/json' }),
  );
  const savedA = mockFileContents.get(`file:///cache/giftmate-exports/${id}/GiftMate.json`) ?? '';
  const savedB = mockFileContents.get('file:///cache/giftmate-exports/22/GiftMate.json') ?? '';
  expect(JSON.parse(savedA)).toMatchObject({
    user: { id },
    localData: {
      recipients: [{ local_id: id, name: 'A' }],
      gifts: [
        {
          local_id: id,
          server_id: id,
          recipient_id: id,
          occurrence_id: id,
          name: 'Gift A',
          estimated_amount_x100: id,
        },
      ],
      event_recipients: [{ event_id: id, recipient_id: id }],
      app_settings_local: [{ key: 'currency', value: 'VND' }],
    },
  });
  expect(JSON.parse(savedB)).toMatchObject({
    user: { id: '22' },
    localData: { recipients: [{ local_id: id, name: 'B' }], gifts: [{ name: 'Gift B' }] },
  });
  expect(savedA).not.toMatch(/secret|Gift B|schedule-A|snooze-A/);
  expect(savedB).not.toMatch(/secret|Gift A|schedule-B|snooze-B/);

  signIn(userA, profileA);
  jest
    .mocked(accountApi.deleteAccount)
    .mockRejectedValueOnce(new ApiError('Sai', 401, 'WRONG_PASSWORD'));
  await expect(requestAccountDeletion(profileA, 'wrong')).rejects.toMatchObject({
    code: 'WRONG_PASSWORD',
  });
  expect(await hasPendingAccountDeletion(id)).toBe(false);
  jest.mocked(accountApi.deleteAccount).mockRejectedValueOnce(new Error('network'));
  jest.mocked(accountApi.deletionCompleted).mockResolvedValue(false);
  await expect(requestAccountDeletion(profileA, 'correct')).resolves.toBe('pending');
  expect(await hasPendingAccountDeletion(id)).toBe(true);
  expect(mockExists(mockJoin(mockDbDirectory, profileA.dbName))).toBe(true);
  expect(notificationScheduler.cancelScheduled).not.toHaveBeenCalled();
  expect(clearSession).not.toHaveBeenCalled();
  expect(await getTrialUsage()).toMatchObject({ recipient: 2 });

  signIn(userB, profileB);
  jest.mocked(accountApi.deletionCompleted).mockResolvedValue(true);
  jest.mocked(notificationScheduler.cancelScheduled).mockResolvedValueOnce(false);
  await reconcileAccountDeletions();
  expect(await hasPendingAccountDeletion(id)).toBe(true);
  expect(mockExists(mockJoin(mockDbDirectory, profileA.dbName))).toBe(true);

  jest.mocked(notificationScheduler.cancelScheduled).mockResolvedValue(true);
  await reconcileAccountDeletions(true);
  expect(clearSession).toHaveBeenCalledWith(id);
  expect(await hasPendingAccountDeletion(id)).toBe(false);
  expect(notificationScheduler.cancelScheduled).toHaveBeenCalledWith('schedule-A');
  expect(notificationScheduler.cancelScheduled).toHaveBeenCalledWith('snooze-A');
  expect(notificationScheduler.cancelScheduled).not.toHaveBeenCalledWith('schedule-B');
  expect(mockExists(mockJoin(mockDbDirectory, profileA.dbName))).toBe(false);
  expect(mockExists(mockJoin(mockDbDirectory, profileB.dbName))).toBe(true);
  expect(mockFileContents.has('file:///cache/giftmate-exports/22/GiftMate.json')).toBe(true);
  expect(await getTrialUsage()).toMatchObject({ recipient: 2 });
  await expect(
    guardedCreate({
      operationId: 'another-recipient',
      profile: await openGuestProfile(),
      kind: 'recipient',
      statements: [
        {
          sql: "INSERT INTO profile.recipients(name,birth_day,birth_month,birth_year) VALUES('Guest',1,1,2000)",
        },
      ],
    }),
  ).resolves.toBe('limit-reached');
});

test('confirmed deletion also clears retired merge data and cancels pending OS reservations', async () => {
  const profile = await createProfile(id, 'A');
  const retired = await openGuestProfile();
  const source = new MockDatabase(mockJoin(mockDbDirectory, retired.dbName));
  try {
    source.exec(`INSERT INTO recipients (local_id,name,birth_day,birth_month,birth_year)
                 VALUES(${id},'Retired guest',1,1,2000)`);
  } finally {
    source.close();
  }
  seedProfile(retired, 'retired');
  await expect(linkGuestProfile(id, retired)).resolves.toEqual(profile);

  const registry = new MockDatabase(mockJoin(mockDbDirectory, 'giftmate-installation.db'));
  try {
    registry
      .prepare(
        `INSERT INTO operations(operation_id,kind,profile_id,state,charged)
                SELECT 'pending-A','reminder',id,'pending',0 FROM profiles WHERE owner=?`,
      )
      .run(id);
  } finally {
    registry.close();
  }

  jest.mocked(useAuthStore.getState).mockReturnValue({
    user: makeUser(id),
    profile,
    clearSession: jest.fn(),
  } as unknown as ReturnType<typeof useAuthStore.getState>);
  jest.mocked(accountApi.deleteAccount).mockResolvedValueOnce(undefined);
  jest.mocked(notificationScheduler.cancelScheduled).mockResolvedValue(true);
  await expect(requestAccountDeletion(profile, 'correct')).resolves.toBe('deleted');
  expect(accountApi.deleteAccount).toHaveBeenCalledWith(
    id,
    'correct',
    expect.stringMatching(/^[a-f0-9]{64}$/),
  );
  expect(accountApi.deletionCompleted).not.toHaveBeenCalled();
  expect(notificationScheduler.cancelScheduled).toHaveBeenCalledWith('pending-A');
  expect(notificationScheduler.cancelScheduled).toHaveBeenCalledWith('schedule-retired');
  expect(mockExists(mockJoin(mockDbDirectory, profile.dbName))).toBe(false);
  expect(mockExists(mockJoin(mockDbDirectory, retired.dbName))).toBe(false);
  expect(await getTrialUsage()).toMatchObject({ recipient: 1 });
});
