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
import { hasExistingData, saveOnboarding } from '@/features/onboarding/api/onboarding.api';
import type {
  FirstRecipient,
  OccasionFields,
  OnboardingOperations,
} from '@/features/onboarding/types/onboarding.types';
import { buildEventDraft, EMPTY_OCCASION } from '@/features/onboarding/utils/onboardingDraft';
import { newOperationId, queryFirst } from '@/services/storage/local-db';
import { getTrialUsage, openGuestProfile } from '@/services/storage/local-storage';
import type { LocalProfile } from '@/types/local-storage';

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (algorithm: string, value: string) =>
    mockCreateHash(algorithm).update(value).digest('hex'),
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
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

  const result = await saveOnboarding(profile, RECIPIENT, OCCASION, operations(), (id) =>
    saved.push(id),
  );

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

test('writes nothing and asks for a draft when the birth date is incomplete', async () => {
  const profile = await openGuestProfile();

  const result = await saveOnboarding(
    profile,
    { ...RECIPIENT, birthYear: '' },
    OCCASION,
    operations(),
    () => undefined,
  );
  expect(result).toEqual({ status: 'needs-birth' });

  expect(await count(profile, 'recipients')).toBe(0);
  expect((await getTrialUsage()).recipient).toBe(0);
});

test('a failed occasion keeps the recipient, and retrying charges nothing twice', async () => {
  const profile = await openGuestProfile();
  const saved: string[] = [];
  const ops = operations();

  // Dịp không hợp lệ: người nhận đã lưu, bước dịp báo lỗi.
  await expect(
    saveOnboarding(profile, RECIPIENT, { ...OCCASION, day: '31', month: '2' }, ops, (id) =>
      saved.push(id),
    ),
  ).rejects.toThrow();
  expect(saved).toHaveLength(1);
  expect(await count(profile, 'recipients')).toBe(1);

  // Thử lại với dịp hợp lệ, dùng ID người nhận đã lưu và mã thao tác của dịp mới.
  const retry = await saveOnboarding(
    profile,
    RECIPIENT,
    OCCASION,
    { ...ops, eventOperationId: newOperationId('retry-event'), savedRecipientId: saved[0] ?? null },
    (id) => saved.push(id),
  );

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
