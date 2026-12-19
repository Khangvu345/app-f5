/** @jest-environment node */
// Kiểm thử tích hợp luồng onboarding trên SQLite thật: lưu người nhận (kèm ngày sinh) và dịp,
// thử lại sau lỗi, hạn mức dùng thử. Không mock API lưu trữ; chỉ thay engine SQLite bằng node:sqlite.
import { createHash as mockCreateHash } from 'node:crypto';
import {
  existsSync as mockExistsSync,
  mkdtempSync,
  readdirSync,
  rmSync as mockRmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join as mockJoin } from 'node:path';
import { Worker as MockWorker } from 'node:worker_threads';

import { createEvent } from '@/features/events/api/events.api';
import {
  completeDraft,
  createDraft,
  hasExistingData,
  saveOnboarding,
} from '@/features/onboarding/api/onboarding.api';
import type {
  FirstRecipient,
  OccasionFields,
  OnboardingOperations,
} from '@/features/onboarding/types/onboarding.types';
import {
  birthFromOccasion,
  buildEventDraft,
  EMPTY_BIRTH,
  EMPTY_OCCASION,
} from '@/features/onboarding/utils/onboardingDraft';
import { deleteRecipient } from '@/features/recipients/api/recipients.api';
import { newOperationId, queryFirst, withProfileDb } from '@/services/storage/local-db';
import {
  getTrialUsage,
  linkGuestProfile,
  openGuestProfile,
} from '@/services/storage/local-storage';
import {
  readOnboardingDraft,
  saveOnboardingDraft,
} from '@/services/storage/onboarding-draft-storage';
import type { LocalProfile } from '@/types/local-storage';

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (algorithm: string, value: string) =>
    mockCreateHash(algorithm).update(value).digest('hex'),
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
// SecureStore thay bằng bộ nhớ trong; SQLite vẫn là SQLite thật bên dưới.
const mockSecureStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => mockSecureStore.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    mockSecureStore.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    mockSecureStore.delete(key);
  },
}));
jest.mock('expo', () => ({ isRunningInExpoGo: () => false }));
jest.mock('expo-notifications', () => ({ AndroidImportance: { DEFAULT: 3 } }));
jest.mock('expo-file-system', () => ({
  File: class {
    private path: string;
    constructor(_directory: string, file: string) {
      this.path = mockJoin(mockDirectory, file);
    }
    get exists() {
      return mockExistsSync(this.path);
    }
    delete() {
      mockRmSync(this.path);
    }
  },
}));

jest.setTimeout(30000);

beforeEach(() => {
  mockSecureStore.clear();
  mockShouldFailMergeCommit = false;
  mockFailDeletion = undefined;
  for (const file of readdirSync(mockDirectory)) {
    mockRmSync(mockJoin(mockDirectory, file), { force: true });
  }
});

afterAll(() => mockRmSync(mockDirectory, { recursive: true, force: true }));

// Jest permits mock-prefixed variables in the hoisted module factory.
// eslint-disable-next-line @typescript-eslint/naming-convention
let mockShouldFailMergeCommit = false;
let mockFailDeletion: string | undefined;

const mockDirectory = mkdtempSync(mockJoin(tmpdir(), 'giftmate-sqlite-'));

jest.mock('expo-sqlite', () => ({
  get defaultDatabaseDirectory() {
    return mockDirectory;
  },
  deleteDatabaseAsync: async (name: string) => {
    if (mockFailDeletion === name) throw new Error('injected file deletion failure');
    mockRmSync(mockJoin(mockDirectory, name));
  },
  openDatabaseAsync: async (name: string) => {
    const worker = new MockWorker(
      `
      const { parentPort, workerData } = require('node:worker_threads');
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(workerData);
      parentPort.on('message', ({ id, action, sql, params }) => {
        try {
          let value;
          if (action === 'exec') db.exec(sql);
          if (action === 'run') { const stmt = db.prepare(sql); stmt.setReadBigInts(true); const r = stmt.run(...params); value = { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) }; }
          if (action === 'first') value = db.prepare(sql).get(...params) ?? null;
          if (action === 'all') value = db.prepare(sql).all(...params);
          if (action === 'close') db.close();
          parentPort.postMessage({ id, value });
        } catch (error) { parentPort.postMessage({ id, error: String(error) }); }
      });
    `,
      { eval: true, workerData: mockJoin(mockDirectory, name) },
    );
    let isTargetAttached = false;
    let next = 0;
    const pending = new Map<
      number,
      { resolve: (value: unknown) => void; reject: (error: Error) => void }
    >();
    worker.on('message', ({ id, value, error }) => {
      const request = pending.get(id);
      pending.delete(id);
      if (error) request?.reject(new Error(error));
      else request?.resolve(value);
    });
    const call = (action: string, sql = '', params: (string | number | null)[] = []) =>
      new Promise<unknown>((resolve, reject) => {
        if (action === 'run' && /ATTACH DATABASE .* AS target/i.test(sql)) isTargetAttached = true;
        if (
          action === 'exec' &&
          sql === 'COMMIT' &&
          isTargetAttached &&
          mockShouldFailMergeCommit
        ) {
          mockShouldFailMergeCommit = false;
          reject(new Error('injected merge commit failure'));
          return;
        }
        const id = next++;
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, action, sql, params });
      });
    return {
      execAsync: (sql: string) => call('exec', sql),
      runAsync: (sql: string, ...params: (string | number | null)[]) =>
        call('run', sql, params.flat()),
      getFirstAsync: (sql: string, ...params: (string | number | null)[]) =>
        call('first', sql, params.flat()),
      getAllAsync: (sql: string, ...params: (string | number | null)[]) =>
        call('all', sql, params.flat()),
      closeAsync: async () => {
        await call('close');
        await worker.terminate();
      },
    };
  },
}));

jest.setTimeout(30000);

const RECIPIENT: FirstRecipient = {
  name: 'Mẹ',
  relationship: 'FAMILY',
  birthDay: '3',
  birthMonth: '11',
  birthYear: '1980',
};
const OTHER_RECIPIENT: FirstRecipient = { ...RECIPIENT, name: 'Bố', birthDay: '5' };
const OCCASION: OccasionFields = { ...EMPTY_OCCASION, day: '3', month: '11' };

function operations(overrides: Partial<OnboardingOperations> = {}): OnboardingOperations {
  return {
    recipientOperationId: newOperationId('test-recipient'),
    eventOperationId: newOperationId('test-event'),
    savedRecipientId: null,
    ...overrides,
  };
}

async function count(profile: LocalProfile, table: 'recipients' | 'events'): Promise<number> {
  const row = await queryFirst<{ n: number }>(
    profile,
    `SELECT count(*) AS n FROM ${table} WHERE deleted_at IS NULL`,
  );
  return row?.n ?? 0;
}

test('stores the recipient birth date exactly and links the occasion to that recipient', async () => {
  const profile = await openGuestProfile();
  const saved: string[] = [];

  const result = await saveOnboarding(profile, RECIPIENT, OCCASION, operations(), (id) => {
    saved.push(id);
  });

  if (result.status !== 'saved') throw new Error('expected saved');
  expect(result).toMatchObject({ status: 'saved', eventTitle: 'Sinh nhật Mẹ' });
  expect(saved).toEqual([result.recipientId]);
  expect(
    await queryFirst(
      profile,
      'SELECT name, birth_day, birth_month, birth_year FROM recipients WHERE CAST(local_id AS TEXT)=?',
      [result.recipientId],
    ),
  ).toEqual({ name: 'Mẹ', birth_day: 3, birth_month: 11, birth_year: 1980 });
  expect(
    await queryFirst(
      profile,
      'SELECT CAST(recipient_id AS TEXT) AS id FROM event_recipients WHERE event_id=?',
      [result.eventId ?? ''],
    ),
  ).toEqual({ id: result.recipientId });
});

test('saves the recipient with birth date when the occasion step is skipped', async () => {
  const profile = await openGuestProfile();

  const result = await saveOnboarding(profile, RECIPIENT, null, operations(), () => undefined);

  expect(result).toMatchObject({ status: 'saved', eventTitle: null, eventId: null });
  expect(await count(profile, 'recipients')).toBe(1);
  expect(await count(profile, 'events')).toBe(0);
  expect(await queryFirst(profile, 'SELECT birth_year FROM recipients')).toEqual({
    birth_year: 1980,
  });
});

test('writes nothing and asks for a draft when the birth date is incomplete and no occasion is chosen', async () => {
  const profile = await openGuestProfile();

  const result = await saveOnboarding(
    profile,
    { ...RECIPIENT, birthDay: '', birthMonth: '', birthYear: '' },
    null,
    operations(),
    () => undefined,
  );
  expect(result).toEqual({ status: 'needs-birth' });

  expect(await count(profile, 'recipients')).toBe(0);
  expect((await getTrialUsage()).recipient).toBe(0);
});

test('an invalid occasion is refused before any recipient is written, and the retry charges once', async () => {
  const profile = await openGuestProfile();
  const saved: string[] = [];
  const ops = operations();

  const refused = await saveOnboarding(
    profile,
    RECIPIENT,
    { ...OCCASION, day: '31', month: '2' },
    ops,
    (id) => {
      saved.push(id);
    },
  );
  expect(refused.status).toBe('invalid-occasion');
  expect(saved).toHaveLength(0);
  expect(await count(profile, 'recipients')).toBe(0);
  expect((await getTrialUsage()).recipient).toBe(0);

  // Thử lại với dịp hợp lệ: người nhận được tạo đúng một lần.
  const retry = await saveOnboarding(profile, RECIPIENT, OCCASION, ops, (id) => {
    saved.push(id);
  });

  expect(retry).toMatchObject({ status: 'saved', eventTitle: 'Sinh nhật Mẹ' });
  expect(saved).toHaveLength(1);
  expect(await count(profile, 'recipients')).toBe(1);
  expect(await count(profile, 'events')).toBe(1);
  expect(await getTrialUsage()).toMatchObject({ recipient: 1, event: 1 });
});

test('retrying with the same operation ids after a lost response does not duplicate the recipient', async () => {
  const profile = await openGuestProfile();
  const ops = operations();

  const first = await saveOnboarding(profile, RECIPIENT, null, ops, () => undefined);
  // Giả lập: app mất trạng thái đã lưu (savedRecipientId = null) nhưng mã thao tác vẫn như cũ.
  const second = await saveOnboarding(profile, RECIPIENT, null, ops, () => undefined);

  expect(first.status).toBe('saved');
  expect(second).toEqual(first);
  expect(await count(profile, 'recipients')).toBe(1);
  expect((await getTrialUsage()).recipient).toBe(1);
});

test('when the event limit is reached the recipient stays, and retries do not add or charge more', async () => {
  const profile = await openGuestProfile();

  const first = await saveOnboarding(profile, RECIPIENT, OCCASION, operations(), () => undefined);
  if (first.status !== 'saved') throw new Error('expected saved');
  // Dùng hết 3 lượt dịp của khách.
  for (const day of ['4', '5']) {
    await createEvent(profile, buildEventDraft({ ...OCCASION, day }, first.recipientId, 'Mẹ'));
  }

  const ops = operations();
  const blocked = await saveOnboarding(profile, OTHER_RECIPIENT, OCCASION, ops, () => undefined);
  expect(blocked.status).toBe('limit-reached');
  if (blocked.status !== 'limit-reached' || blocked.recipientId === null) {
    throw new Error('expected the second recipient to be kept');
  }
  const retry = await saveOnboarding(
    profile,
    OTHER_RECIPIENT,
    OCCASION,
    { ...ops, savedRecipientId: blocked.recipientId },
    () => undefined,
  );

  expect(retry).toEqual({ status: 'limit-reached', recipientId: blocked.recipientId });
  expect(await count(profile, 'recipients')).toBe(2);
  expect(await getTrialUsage()).toMatchObject({ recipient: 2, event: 3 });

  // Bỏ qua dịp: không tạo thêm người nhận và vẫn hoàn tất được.
  const skipped = await saveOnboarding(
    profile,
    OTHER_RECIPIENT,
    null,
    { ...ops, savedRecipientId: blocked.recipientId },
    () => undefined,
  );
  expect(skipped).toMatchObject({ status: 'saved', recipientId: blocked.recipientId });
  expect(await count(profile, 'recipients')).toBe(2);
});

test('reports limit-reached without a recipient once the recipient trial is used up', async () => {
  const profile = await openGuestProfile();
  await saveOnboarding(profile, RECIPIENT, null, operations(), () => undefined);
  await saveOnboarding(profile, OTHER_RECIPIENT, null, operations(), () => undefined);

  const third = await saveOnboarding(
    profile,
    { ...RECIPIENT, name: 'Chị' },
    null,
    operations(),
    () => undefined,
  );

  expect(third).toEqual({ status: 'limit-reached', recipientId: null });
  expect(await count(profile, 'recipients')).toBe(2);
});

test('detects existing data only once a recipient or event exists', async () => {
  const profile = await openGuestProfile();
  expect(await hasExistingData(profile)).toBe(false);

  await saveOnboarding(profile, RECIPIENT, null, operations(), () => undefined);

  expect(await hasExistingData(profile)).toBe(true);
});

// --- Nháp onboarding theo hồ sơ (review PR #60) ---

const BIRTH = { birthDay: '3', birthMonth: '11', birthYear: '1980' };
const NO_YEAR: OccasionFields = { ...OCCASION, isYearUnknown: true, year: '' };

async function usage() {
  const { recipient, event } = await getTrialUsage();
  return { recipient, event };
}

test('a full solar birthday becomes the birth date, so the real profile is created at once', async () => {
  const profile = await openGuestProfile();
  const occasion: OccasionFields = { ...OCCASION, year: '1980', isYearUnknown: false };
  const birth = birthFromOccasion(occasion, 'Mẹ') ?? EMPTY_BIRTH;

  const result = await saveOnboarding(
    profile,
    { name: 'Mẹ', relationship: 'FAMILY', ...birth },
    occasion,
    operations(),
    () => undefined,
  );

  expect(result.status).toBe('saved');
  const row = await queryFirst<{ birth_year: number }>(
    profile,
    'SELECT birth_year FROM recipients WHERE deleted_at IS NULL',
  );
  expect(row?.birth_year).toBe(1980);
  expect({
    recipients: await count(profile, 'recipients'),
    events: await count(profile, 'events'),
  }).toEqual({ recipients: 1, events: 1 });
  expect(await usage()).toEqual({ recipient: 1, event: 1 });
});

test('"I do not remember the year" writes nothing until the draft is completed, then charges once', async () => {
  const profile = await openGuestProfile();
  expect(birthFromOccasion(NO_YEAR, 'Mẹ')).toBeNull();
  const draft = createDraft({ name: 'Mẹ', relationship: 'FAMILY' }, NO_YEAR);
  await saveOnboardingDraft(profile, draft);
  expect(draft).toMatchObject({ knownBirthDay: '3', knownBirthMonth: '11' });
  expect(await usage()).toEqual({ recipient: 0, event: 0 });

  const done = await completeDraft(profile, draft, BIRTH);

  expect(done).toMatchObject({ status: 'saved', eventTitle: 'Sinh nhật Mẹ' });
  expect(await readOnboardingDraft(profile)).toBeNull();
  expect(await count(profile, 'recipients')).toBe(1);
  expect(await count(profile, 'events')).toBe(1);
  expect(await usage()).toEqual({ recipient: 1, event: 1 });
});

test('a draft with a skipped occasion creates only the recipient', async () => {
  const profile = await openGuestProfile();
  const draft = createDraft({ name: 'Mẹ', relationship: 'FAMILY' }, null);
  await saveOnboardingDraft(profile, draft);

  expect(await completeDraft(profile, draft, BIRTH)).toMatchObject({
    status: 'saved',
    eventId: null,
  });
  expect(await count(profile, 'recipients')).toBe(1);
  expect(await count(profile, 'events')).toBe(0);
  expect(await usage()).toEqual({ recipient: 1, event: 0 });
});

test('when the birth date differs from the occasion date, the occasion follows the birth date', async () => {
  const profile = await openGuestProfile();
  const draft = createDraft(
    { name: 'Mẹ', relationship: 'FAMILY' },
    { ...OCCASION, day: '10', month: '5' },
  );
  await saveOnboardingDraft(profile, draft);

  const done = await completeDraft(profile, draft, {
    birthDay: '11',
    birthMonth: '5',
    birthYear: '2000',
  });

  expect(done).toMatchObject({ status: 'saved', eventTitle: 'Sinh nhật Mẹ' });
  expect(await queryFirst(profile, 'SELECT original_day, original_month FROM events')).toEqual({
    original_day: 11,
    original_month: 5,
  });
  expect(await readOnboardingDraft(profile)).toBeNull();
});

test('a recipient ID above 2^53 is matched exactly, not rounded to a neighbouring recipient', async () => {
  const profile = await openGuestProfile();
  // Người nhận có ID đúng bằng số làm tròn của 9007199254740993 (…992).
  await withProfileDb(profile, (db) =>
    db.runAsync(
      "INSERT INTO recipients (local_id, name, relationship) VALUES (9007199254740992, 'Bố', 'FRIEND')",
    ),
  );
  const draft = createDraft({ name: 'Mẹ', relationship: 'FAMILY' }, OCCASION, '9007199254740993');
  await saveOnboardingDraft(profile, draft);

  expect(await completeDraft(profile, draft, BIRTH)).toEqual({ status: 'recipient-gone' });
  expect(await count(profile, 'events')).toBe(0);
});

test('a name that makes the event title longer than 150 characters is refused before saving', async () => {
  const profile = await openGuestProfile();
  const longName = 'A'.repeat(145);
  const result = await saveOnboarding(
    profile,
    { ...RECIPIENT, name: longName },
    OCCASION,
    operations(),
    () => undefined,
  );

  expect(result).toMatchObject({ status: 'invalid-occasion' });
  expect(await count(profile, 'recipients')).toBe(0);
  expect((await getTrialUsage()).recipient).toBe(0);
});

test('choosing unknown year saves the recipient without a year and a yearly occasion', async () => {
  const profile = await openGuestProfile();
  const result = await saveOnboarding(
    profile,
    { ...RECIPIENT, birthYear: '' },
    { ...OCCASION, isYearUnknown: true, year: '' },
    operations(),
    () => undefined,
  );

  expect(result).toMatchObject({ status: 'saved', eventTitle: 'Sinh nhật Mẹ' });
  expect(
    await queryFirst(profile, 'SELECT birth_year, birth_day, birth_month FROM recipients'),
  ).toEqual({
    birth_year: null,
    birth_day: 3,
    birth_month: 11,
  });
  expect(await queryFirst(profile, 'SELECT original_year FROM events')).toEqual({
    original_year: null,
  });
});

test('when the event trial is full the occasion stays pending and is added after login', async () => {
  const guest = await openGuestProfile();
  const first = await saveOnboarding(guest, RECIPIENT, OCCASION, operations(), () => undefined);
  if (first.status !== 'saved') throw new Error('expected saved');
  for (const day of ['4', '5']) {
    await createEvent(guest, buildEventDraft({ ...OCCASION, day }, first.recipientId, 'Mẹ'));
  }
  const draft = createDraft({ name: 'Bố', relationship: 'FAMILY' }, OCCASION);
  await saveOnboardingDraft(guest, draft);

  const blocked = await completeDraft(guest, draft, { ...BIRTH, birthDay: '5' });
  expect(blocked.status).toBe('event-limit');
  const pending = await readOnboardingDraft(guest);
  // Dịp theo ngày sinh đã nhập (5/11/1980), không còn theo ngày 3/11 ban đầu.
  const followed = { ...OCCASION, day: '5', month: '11', year: '1980', isYearUnknown: false };
  expect(pending).toMatchObject({ occasion: followed, recipientId: expect.any(String) });
  // Thử lại khi vẫn hết lượt: không thêm người nhận, không trừ thêm lượt.
  expect((await completeDraft(guest, pending!, EMPTY_BIRTH)).status).toBe('event-limit');
  expect(await usage()).toEqual({ recipient: 2, event: 3 });
  expect(await count(guest, 'recipients')).toBe(2);

  // Đăng nhập: hồ sơ Khách thành hồ sơ tài khoản, nháp vẫn còn và dịp được thêm.
  const account = await linkGuestProfile('501');
  const carried = await readOnboardingDraft(account);
  expect(carried).toMatchObject({ recipientId: pending?.recipientId, occasion: followed });
  expect(await completeDraft(account, carried!, EMPTY_BIRTH)).toMatchObject({ status: 'saved' });
  expect(await count(account, 'recipients')).toBe(2);
  expect(await count(account, 'events')).toBe(4);
  expect(await readOnboardingDraft(account)).toBeNull();
});

test('drafts are separated by profile and follow a guest merged into an existing account', async () => {
  // Tài khoản B đã có dữ liệu riêng trên máy.
  const firstGuest = await openGuestProfile();
  await saveOnboarding(firstGuest, RECIPIENT, null, operations(), () => undefined);
  const account = await linkGuestProfile('777');

  // Khách A mới: người nhận đã lưu, dịp còn chờ.
  const guest = await openGuestProfile();
  expect(guest.dbName).not.toBe(account.dbName);
  const ops = { recipient: newOperationId('t-r'), event: newOperationId('t-e') };
  const saved = await saveOnboarding(
    guest,
    OTHER_RECIPIENT,
    null,
    operations({ recipientOperationId: ops.recipient }),
    () => undefined,
  );
  if (saved.status !== 'saved') throw new Error('expected saved');
  await saveOnboardingDraft(
    guest,
    createDraft({ name: 'Bố', relationship: 'FAMILY' }, OCCASION, saved.recipientId, ops),
  );

  // Hồ sơ B không thấy nháp của A.
  expect(await readOnboardingDraft(account)).toBeNull();
  const accountRecipient = await queryFirst<{ local_id: string }>(
    account,
    'SELECT CAST(local_id AS TEXT) AS local_id FROM recipients',
  );

  // A đăng nhập vào B: hai hồ sơ được gộp, nháp chuyển sang với ID người nhận mới.
  const merged = await linkGuestProfile('777', guest);
  expect(merged.dbName).toBe(account.dbName);
  const moved = await readOnboardingDraft(merged);
  expect(moved?.recipientId).not.toBeNull();
  expect(moved?.recipientId).not.toBe(accountRecipient?.local_id);
  const target = await queryFirst<{ name: string }>(
    merged,
    'SELECT name FROM recipients WHERE local_id=?',
    [Number(moved?.recipientId)],
  );
  expect(target?.name).toBe('Bố');
  // Thử lại bước người nhận với mã cũ không tạo bản sao sau khi gộp.
  expect(await completeDraft(merged, moved!, EMPTY_BIRTH)).toMatchObject({ status: 'saved' });
  expect(await count(merged, 'recipients')).toBe(2);
  expect(await count(merged, 'events')).toBe(1);
  expect(await readOnboardingDraft(merged)).toBeNull();
  expect(await readOnboardingDraft(guest)).toBeNull();
});

test('a pending occasion whose recipient was deleted drops the draft instead of getting stuck', async () => {
  const profile = await openGuestProfile();
  const saved = await saveOnboarding(profile, OTHER_RECIPIENT, null, operations(), () => undefined);
  if (saved.status !== 'saved') throw new Error('expected saved');
  const draft = createDraft({ name: 'Bố', relationship: 'FAMILY' }, OCCASION, saved.recipientId);
  await saveOnboardingDraft(profile, draft);
  await deleteRecipient(profile, saved.recipientId);

  expect(await completeDraft(profile, draft, EMPTY_BIRTH)).toEqual({ status: 'recipient-gone' });
  expect(await readOnboardingDraft(profile)).toBeNull();
  expect(await count(profile, 'events')).toBe(0);
  expect(await usage()).toEqual({ recipient: 1, event: 0 });
});

test('an entry blocked by the recipient trial is kept as a draft and saved once after login', async () => {
  const guest = await openGuestProfile();
  await saveOnboarding(guest, RECIPIENT, null, operations(), () => undefined);
  await saveOnboarding(guest, OTHER_RECIPIENT, null, operations(), () => undefined);
  const entry = { name: 'Chị', relationship: 'FAMILY' as const, ...BIRTH };
  const occasion: OccasionFields = { ...OCCASION, year: '1980', isYearUnknown: false };

  const blocked = await saveOnboarding(guest, entry, occasion, operations(), () => undefined);
  expect(blocked).toEqual({ status: 'limit-reached', recipientId: null });
  await saveOnboardingDraft(guest, createDraft(entry, occasion));
  expect(await readOnboardingDraft(guest)).toMatchObject({
    name: 'Chị',
    knownBirthYear: '1980',
    recipientId: null,
  });
  expect(await usage()).toEqual({ recipient: 2, event: 0 });

  const account = await linkGuestProfile('601');
  const draft = await readOnboardingDraft(account);
  if (!draft) throw new Error('expected the draft to follow the login');
  const done = await completeDraft(account, draft, {
    birthDay: draft.knownBirthDay,
    birthMonth: draft.knownBirthMonth,
    birthYear: draft.knownBirthYear,
  });

  expect(done).toMatchObject({ status: 'saved', eventTitle: 'Sinh nhật Chị' });
  expect(await count(account, 'recipients')).toBe(3);
  expect(await count(account, 'events')).toBe(1);
  expect(await readOnboardingDraft(account)).toBeNull();
});
