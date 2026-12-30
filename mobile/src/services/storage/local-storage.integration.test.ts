/** @jest-environment node */
import { spawnSync } from 'node:child_process';
import { createHash as mockCreateHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync as mockExistsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync as mockRmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join as mockJoin } from 'node:path';
import { DatabaseSync as MockDatabaseSync } from 'node:sqlite';
import { Worker as MockWorker } from 'node:worker_threads';

import {
  currentSession,
  rememberResult,
  saveIdea,
  savedDestination,
  unsaveIdea,
  seeCard,
  setFavourite,
  favourites,
  clearViews,
  productHistory,
  isGiven,
  cachedResults,
  historyLabels,
  contextFor,
  resolveProposal,
  proposals,
} from '@/features/ai-gifts/services/result-storage';
import type { GiftResult } from '@/features/ai-gifts/services/suggestions';
import { listTasks } from '@/features/events/api/event-detail.api';
import {
  createEvent,
  deleteEvent,
  listOccurrencesBetween,
  listOccurrencesInMonth,
  updateEvent,
} from '@/features/events/api/events.api';
import type { EventDraft } from '@/features/events/types/events.types';
import * as eventDates from '@/features/events/utils/dates';
import {
  createIdea as createCollectionIdea,
  createGivenGift,
  DuplicateGiftError,
  getGift,
  SplitExpenseError,
  transitionGift,
  updateGift,
} from '@/features/gifts/api/gifts.api';
import { notificationScheduler } from '@/features/notifications/api/notification.scheduler';
import {
  refreshEventReminders,
  refreshProfileReminders,
  listReminderRules,
  saveReminderRules,
  snoozeNextReminder,
} from '@/features/notifications/api/reminders.api';
import {
  createRecipient,
  deleteRecipient,
  getRecipientDetail,
  updateRecipient,
  listGivenGifts,
  listRecipientItems,
} from '@/features/recipients/api/recipients.api';
import * as recipientDates from '@/features/recipients/utils/recipientDates';
import type { LocalProfile, ReminderScheduler } from '@/types/local-storage';

import { event12Fixture } from './__fixtures__/event-12';
import type { Idea, ExpenseInput, GiftStatus } from './gifts';
import {
  createIdea,
  editIdea,
  archiveGift,
  loadGiftBook,
  updateGiftStatus,
  loadExpenses,
  saveExpense,
  archiveExpense,
  findDuplicateGifts,
  displayAmount,
  NEXT_STATUS,
} from './gifts';
import { queryFirst } from './local-db';
import {
  deleteLocalAccountProfile,
  exportLocalProfile,
  getTrialUsage,
  guardedCreate,
  guardedCreateEvent,
  linkGuestProfile,
  listReminderProfiles,
  MissingLocalProfileError,
  openGuestProfile,
  openAccountProfile,
  readLocalAccountSettings,
  saveLocalAccountSettings,
  scheduleReminder,
  reconcileReminders,
} from './local-storage';

let mockAiProfile: LocalProfile;
jest.mock('@/store/auth.store', () => ({
  useAuthStore: {
    getState: () => ({
      profile: mockAiProfile,
      user: { id: mockAiProfile.serverUserId, role: 'USER' },
      getSessionIdentity: () => 1,
    }),
  },
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (algorithm: string, value: string) =>
    mockCreateHash(algorithm).update(value).digest('hex'),
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo', () => ({ isRunningInExpoGo: () => false }));
jest.mock('expo-secure-store', () => ({ deleteItemAsync: jest.fn(async () => undefined) }));
jest.mock('expo-notifications', () => ({ AndroidImportance: { DEFAULT: 3 } }));
jest.mock('expo-file-system', () => ({
  File: class {
    private path: string;
    constructor(_directory: string, file: string) {
      this.path = mockJoin(mockDirectory, file);
    }
    get exists() {
      // Expo Go trên Android có thể không nhìn thấy file mà expo-sqlite đang đọc.
      return !this.path.endsWith('.db') && mockExistsSync(this.path);
    }
    delete() {
      mockRmSync(this.path);
    }
  },
}));

jest.setTimeout(30000);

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
    if (!mockExistsSync(mockJoin(mockDirectory, name))) {
      throw Object.assign(new Error('missing database'), { code: 'ERR_DATABASE_NOT_FOUND' });
    }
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

beforeEach(() => {
  mockShouldFailMergeCommit = false;
  mockFailDeletion = undefined;
  for (const file of readdirSync(mockDirectory)) {
    mockRmSync(mockJoin(mockDirectory, file), { force: true });
  }
});

afterAll(() => mockRmSync(mockDirectory, { recursive: true, force: true }));

const recipient = (id: string) => ({
  sql: "INSERT INTO profile.recipients(local_id,name,relationship) VALUES(?,?,'FRIEND')",
  params: [id, 'Friend'],
});
const id = (n: number) => String(n);

test.each([false, true])(
  'partial restore never initializes a missing registered guest file (charged: %s)',
  async (charged) => {
    const guest = await openGuestProfile();
    if (charged) {
      await guardedCreate({
        profile: guest,
        kind: 'recipient',
        operationId: 'before-backup',
        statements: [recipient('1')],
      });
    }
    const usage = { recipient: Number(charged), event: 0, reminder: 0, idea: 0 };
    expect(await getTrialUsage()).toEqual(usage);

    const profilePath = mockJoin(mockDirectory, guest.dbName);
    const backupPath = `${profilePath}.backup`;
    copyFileSync(profilePath, backupPath);
    mockRmSync(profilePath);

    await expect(openGuestProfile()).rejects.toThrow(MissingLocalProfileError);
    await expect(queryFirst(guest, 'SELECT 1 FROM recipients')).rejects.toThrow(
      MissingLocalProfileError,
    );
    expect(await getTrialUsage()).toEqual(usage);

    copyFileSync(backupPath, profilePath);
    const restored = await openGuestProfile();
    expect(restored).toEqual(guest);
    expect(await listRecipientItems(restored)).toHaveLength(Number(charged));
    expect(await getTrialUsage()).toEqual(usage);
  },
);

test('future birthdays never consume a trial or overwrite a saved birthday, and old errors can be corrected', async () => {
  const guest = await openGuestProfile();
  const values = {
    name: 'Mai',
    relationship: null,
    ageGroup: null,
    birthDay: '02',
    birthMonth: '03',
    birthYear: '3000',
    likes: [],
    avoids: [],
    notes: '',
  };
  await expect(createRecipient(guest, values, 'birth')).rejects.toThrow(/Năm sinh/);
  expect((await getTrialUsage()).recipient).toBe(0);
  expect(await listRecipientItems(guest)).toEqual([]);
  const valid = { ...values, birthYear: '2000' };
  expect(await createRecipient(guest, valid, 'birth')).toBe('created');
  await expect(updateRecipient(guest, '1', values, '[2,3,2000]')).rejects.toThrow();
  expect((await getRecipientDetail(guest, '1'))?.birthYear).toBe(2000);

  const db = new MockDatabaseSync(mockJoin(mockDirectory, guest.dbName));
  try {
    db.exec('UPDATE recipients SET birth_year=3000 WHERE local_id=1');
  } finally {
    db.close();
  }
  expect(await getRecipientDetail(guest, '1')).toMatchObject({
    birthYear: 3000,
    birthError: expect.stringMatching(/Năm sinh/),
    age: null,
    nextOccasion: null,
  });
  expect((await listRecipientItems(guest))[0].nextOccasion).toBeNull();
  await updateRecipient(guest, '1', valid, '[2,3,3000]');
  expect(await getRecipientDetail(guest, '1')).toMatchObject({
    birthYear: 2000,
    birthError: null,
    age: expect.any(Number),
  });
  expect((await getTrialUsage()).recipient).toBe(1);
});

test('UC-15 lưu kết quả đúng người, gộp một lần, xác nhận mâu thuẫn và giữ nguyên thực chi', async () => {
  const a = await linkGuestProfile('718');
  mockAiProfile = a;
  const session = currentSession();
  const db = new MockDatabaseSync(mockJoin(mockDirectory, a.dbName));
  try {
    db.exec(
      "INSERT INTO recipients(local_id,name,birth_day,birth_month,birth_year) VALUES(1,'An',2,3,1990),(2,'Bình',2,3,NULL)",
    );
    const day = jest.spyOn(recipientDates, 'todayIso').mockReturnValue('2026-03-01');
    try {
      expect((await getRecipientDetail(a, '1'))?.age).toBe(35);
      day.mockReturnValue('2026-03-02');
      expect((await getRecipientDetail(a, '1'))?.age).toBe(36);
      expect((await getRecipientDetail(a, '2'))?.age).toBeNull();
    } finally {
      day.mockRestore();
    }
    const product = {
      requestId: '91',
      suggestionId: '9007199254740993',
      productId: '83',
      productVersion: 1,
      position: 1,
      title: 'Đèn',
      priceVnd: 450000,
      reason: 'Đọc sách',
      storeAddress: 'Cửa hàng thử',
    };
    const result: GiftResult = {
      requestId: '91',
      status: 'GENERATED',
      catalogVersion: '1',
      suggestions: [product],
      quota: {
        planType: 'FREE',
        requestsPerDay: 2,
        requestsUsedToday: 1,
        requestsRemainingToday: 1,
        suggestionsPerRequest: 3,
        quotaDate: '2026-12-15',
      },
    };
    const draft = {
      interests: ['Đọc   sách', 'đọc sách'],
      occupations: ['Kỹ sư', 'KỸ SƯ'],
      avoid: ['Đọc sách'],
      proposedBirth: '03/03/1990',
      occasion: 'Sinh nhật',
      instruction: 'Chỉ lần này',
      minimum: '',
      maximum: '500000',
    };
    const dest = { recipientId: '1', occasion: 'Sinh nhật', occurrenceId: null };
    await expect(
      rememberResult(session, dest, { ...draft, proposedBirth: '01/01/3000' }, result, () => true),
    ).rejects.toThrow(/Năm sinh/);
    expect(await proposals(a, '1')).toEqual([]);
    await expect(rememberResult(session, dest, draft, result, () => false)).rejects.toThrow();
    for (const status of ['EMPTY', 'FAILED'] as const) {
      await rememberResult(
        session,
        dest,
        draft,
        { ...result, status, suggestions: [] },
        () => true,
      );
    }
    expect(await cachedResults(a)).toEqual([]);
    expect(await getRecipientDetail(a, '1')).toMatchObject({
      occupations: [],
      likes: [],
      birthDay: 2,
    });
    await Promise.all([
      rememberResult(session, dest, draft, result, () => true),
      rememberResult(session, dest, draft, result, () => true),
    ]);
    expect(await contextFor(a, '91')).toEqual(dest);
    expect((await historyLabels(a)).get('91')).toBe('An · Sinh nhật');
    expect(db.prepare('SELECT count(*) n FROM recipient_preferences').get()?.n).toBe(2);
    expect(
      db.prepare('SELECT birth_day,occupations_json FROM recipients WHERE local_id=1').get(),
    ).toMatchObject({ birth_day: 2, occupations_json: '["Kỹ sư"]' });
    const pending = await proposals(a, '1');
    expect(pending).toHaveLength(1);
    await resolveProposal(session, '1', pending[0], true);
    expect(db.prepare('SELECT birth_day FROM recipients WHERE local_id=1').get()?.birth_day).toBe(
      3,
    );
    // M05: mở lại SQLite bằng kết nối riêng để kiểm tra sau từng quyết định.
    const reread = () => {
      const fresh = new MockDatabaseSync(mockJoin(mockDirectory, a.dbName), { readOnly: true });
      try {
        return fresh
          .prepare(
            `SELECT name,birth_day,
          (SELECT count(*) FROM ai_profile_proposals WHERE recipient_id=1) pending
          FROM recipients WHERE local_id=1`,
          )
          .get();
      } finally {
        fresh.close();
      }
    };
    expect(reread()).toMatchObject({ birth_day: 3, pending: 0 });
    const conflict = { ...draft, proposedBirth: undefined, proposedName: 'QA đổi tên' };
    const retryResult = { ...result, requestId: '981' };
    await expect(
      rememberResult(session, dest, conflict, retryResult, () => false),
    ).rejects.toThrow();
    for (const status of ['FAILED', 'EMPTY'] as const) {
      await rememberResult(
        session,
        dest,
        conflict,
        { ...retryResult, status, suggestions: [] },
        () => true,
      );
    }
    expect(reread()).toMatchObject({ name: 'An', pending: 0 });
    await rememberResult(session, dest, conflict, retryResult, () => true);
    await rememberResult(session, dest, conflict, retryResult, () => true);
    expect(reread()).toMatchObject({ name: 'An', pending: 1 });
    await resolveProposal(session, '1', (await proposals(a, '1'))[0], false);
    await rememberResult(session, dest, conflict, retryResult, () => true);
    expect(reread()).toMatchObject({ name: 'An', pending: 0 });
    await Promise.all([saveIdea(session, dest, product), saveIdea(session, dest, product)]);
    expect(
      db
        .prepare(
          'SELECT status,source,suggestion_server_id,ai_occasion,estimated_amount_x100 FROM gifts',
        )
        .all(),
    ).toEqual([
      {
        status: 'IDEA',
        source: 'AI',
        suggestion_server_id: '9007199254740993',
        ai_occasion: 'Sinh nhật',
        estimated_amount_x100: 45000000,
      },
    ]);
    expect(await cachedResults(a)).toEqual([retryResult, result]);
    expect(db.prepare('SELECT count(*) n FROM expenses').get()?.n).toBe(0);
    await setFavourite(session, product, true);
    await Promise.all([seeCard(session, dest, product), seeCard(session, dest, product)]);
    expect(db.prepare('SELECT count(*) n FROM ai_card_views').get()?.n).toBe(1);
    expect((await productHistory(a, '2')).seen.size).toBe(0);
    await clearViews(session);
    expect(await favourites(a)).toEqual([product]);
    await unsaveIdea(session, dest, product);
    await saveIdea(session, dest, product);
    for (const state of ['SELECTED', 'PURCHASED', 'GIVEN']) {
      db.prepare(
        "UPDATE gifts SET status=?,purchased_on='2026-12-15',given_on='2026-12-15' WHERE deleted_at IS NULL",
      ).run(state);
      expect(isGiven(await productHistory(a, '1'), product)).toBe(state === 'GIVEN');
      if (state === 'PURCHASED') {
        db.exec(
          "INSERT INTO expenses(gift_id,expense_type,amount_x100,occurred_at) SELECT local_id,'GIFT',45000000,'2026-12-15' FROM gifts WHERE deleted_at IS NULL",
        );
      }
      await expect(unsaveIdea(session, dest, product)).rejects.toThrow();
    }
    expect(db.prepare('SELECT amount_x100 FROM expenses WHERE deleted_at IS NULL').all()).toEqual([
      { amount_x100: 45000000 },
    ]);
    expect(db.prepare('SELECT count(*) n FROM gifts WHERE deleted_at IS NULL').get()?.n).toBe(1);
    await expect(deleteRecipient(a, '1', true)).rejects.toThrow();
    await seeCard(session, { ...dest, recipientId: '2' }, product);
    await deleteRecipient(a, '2', false);
    expect((await productHistory(a, '2')).seen.size).toBe(1);
    db.exec("INSERT INTO recipients(local_id,name) VALUES(3,'QA')");
    await seeCard(session, { ...dest, recipientId: '3' }, product);
    await deleteRecipient(a, '3', true);
    expect((await productHistory(a, '3')).seen.size).toBe(0);
    db.exec("INSERT INTO recipients(local_id,name) VALUES(4,'Người trên máy mới')");
    const more = {
      ...draft,
      occupations: ['Kỹ sư', 'Giáo viên'],
      interests: ['Đọc sách', 'Vẽ'],
      proposedRelationship: 'FRIEND' as const,
    };
    await rememberResult(session, dest, more, { ...result, requestId: '93' }, () => true);
    expect(await getRecipientDetail(a, '1')).toMatchObject({
      occupations: ['Kỹ sư', 'Giáo viên'],
      likes: ['Đọc sách', 'Vẽ'],
      relationship: 'FRIEND',
    });
    await updateRecipient(a, '1', {
      name: 'An',
      relationship: 'FRIEND',
      ageGroup: null,
      birthDay: '3',
      birthMonth: '3',
      birthYear: '1990',
      occupations: ['Giáo   viên', 'GIÁO VIÊN'],
      likes: ['Vẽ'],
      avoids: ['Đọc sách'],
      notes: '',
    });
    expect(await getRecipientDetail(a, '1')).toMatchObject({
      occupations: ['Giáo viên'],
      likes: ['Vẽ'],
      avoids: ['Đọc sách'],
      birthDay: 3,
    });
    const remote = { ...product, requestId: '92', suggestionId: '9007199254740995' };
    const selected = { recipientId: '4', occasion: 'Kỷ niệm', occurrenceId: null };
    expect(await contextFor(a, remote.requestId)).toBeNull();
    expect(await savedDestination(a, remote.suggestionId)).toBeNull();
    await Promise.all([saveIdea(session, selected, remote), saveIdea(session, selected, remote)]);
    expect(await savedDestination(a, remote.suggestionId)).toEqual(selected);
    const reopened = new MockDatabaseSync(mockJoin(mockDirectory, a.dbName), { readOnly: true });
    try {
      expect(
        reopened
          .prepare(
            'SELECT status,recipient_id,ai_occasion FROM gifts WHERE suggestion_server_id=? AND deleted_at IS NULL',
          )
          .all(remote.suggestionId),
      ).toEqual([{ status: 'IDEA', recipient_id: 4, ai_occasion: 'Kỷ niệm' }]);
    } finally {
      reopened.close();
    }
    db.exec('UPDATE recipients SET deleted_at=CURRENT_TIMESTAMP WHERE local_id=1');
    expect((await historyLabels(a)).has('91')).toBe(false);
    expect((await cachedResults(a)).some((r) => r.requestId === '91')).toBe(true);
    const b = await linkGuestProfile('719');
    mockAiProfile = b;
    await expect(saveIdea(session, dest, product)).rejects.toThrow();
    expect(await cachedResults(b)).toEqual([]);
    expect((await historyLabels(b)).size).toBe(0);
    expect(await favourites(b)).toEqual([]);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally {
    db.close();
  }
});

test('collection blocks skipped states, duplicate writes and moving recorded expenses', async () => {
  const account = await linkGuestProfile('114');
  const db = new MockDatabaseSync(mockJoin(mockDirectory, account.dbName));
  try {
    db.exec(
      readFileSync(
        mockJoin(
          __dirname,
          '../../../../backend/src/main/resources/db/test-data/14-chi-phi-local.sql',
        ),
        'utf8',
      ),
    );
    const large = '9007199254740993';
    const idea = {
      recipientId: large,
      occurrenceId: large,
      name: 'Hoa',
      category: 'Trang trí',
      estimatedVnd: 100000,
      productUrl: null,
      note: null,
    };
    await createCollectionIdea(account, idea, 'blocked-idea');
    const id = (
      db
        .prepare(
          "SELECT CAST(local_id AS TEXT) id FROM gifts WHERE status='IDEA' AND deleted_at IS NULL",
        )
        .get() as { id: string }
    ).id;
    const snapshot = () =>
      db
        .prepare(
          'SELECT status,purchased_on,given_on,(SELECT count(*) FROM expenses WHERE gift_id=gifts.local_id) costs FROM gifts WHERE local_id=?',
        )
        .get(id);
    const before = snapshot();
    await expect(
      transitionGift(account, id, { to: 'GIVEN', date: '2027-01-01', amountVnd: 50000 }),
    ).rejects.toThrow();
    expect(snapshot()).toEqual(before);
    await transitionGift(account, id, { to: 'SELECTED', date: '2027-01-01' });
    const purchase = { to: 'PURCHASED' as const, date: '2027-01-01', amountVnd: 50000 };
    await transitionGift(account, id, purchase);
    await transitionGift(account, id, purchase);
    expect(snapshot()).toMatchObject({ status: 'PURCHASED', costs: 1 });
    await expect(updateGift(account, id, { ...idea, occurrenceId: null })).rejects.toThrow(
      'giữ nguyên dịp',
    );
    expect(
      db.prepare('SELECT CAST(occurrence_id AS TEXT) id FROM gifts WHERE local_id=?').get(id),
    ).toEqual({ id: large });
    await expect(
      transitionGift(account, id, { to: 'GIVEN', date: '2027-01-01' }),
    ).rejects.toBeInstanceOf(DuplicateGiftError);
    expect(snapshot()).toMatchObject({ status: 'PURCHASED', given_on: null });
    await transitionGift(account, id, {
      to: 'GIVEN',
      date: '2027-01-01',
      duplicateConfirmed: true,
    });
    const given = {
      recipientId: large,
      occurrenceId: large,
      name: ' HOA ',
      category: 'Trang trí',
      givenOn: '2027-01-01',
      amountVnd: 10000,
      extraVnd: null,
      reaction: null,
      note: null,
    };
    const count = () =>
      db
        .prepare(
          'SELECT (SELECT count(*) FROM gifts) gifts,(SELECT count(*) FROM expenses) expenses',
        )
        .get();
    const original = count();
    await expect(createGivenGift(account, given, 'dup')).rejects.toBeInstanceOf(DuplicateGiftError);
    expect(count()).toEqual(original);
    await createGivenGift(account, given, 'dup', true);
    const once = count();
    await createGivenGift(account, given, 'dup');
    expect(count()).toEqual(once);
    await expect(
      createGivenGift(account, { ...given, recipientId: '2', occurrenceId: null }, 'other'),
    ).resolves.toBe('created');
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally {
    db.close();
  }
});

test('quota, idempotence, rollback, and cross-file profile merge use real SQLite', async () => {
  const guest = await openGuestProfile();
  const create = (n: number) =>
    guardedCreate({
      profile: guest,
      kind: 'recipient',
      operationId: `r${n}`,
      statements: [recipient(id(n))],
    });
  expect(
    await create(1).catch((e) => {
      throw new Error('first recipient: ' + e.message);
    }),
  ).toBe('created');
  expect(await create(1)).toBe('already-created');
  await expect(
    guardedCreate({
      profile: guest,
      kind: 'recipient',
      operationId: 'bad',
      statements: [recipient(id(2)), recipient(id(2))],
    }),
  ).rejects.toThrow();
  expect((await getTrialUsage()).recipient).toBe(1);
  expect((await Promise.all([create(2), create(3)])).sort()).toEqual(['created', 'limit-reached']);
  const account = await linkGuestProfile('9007199254740993');
  const guest2 = await openGuestProfile();
  const source = new MockDatabaseSync(mockJoin(mockDirectory, guest2.dbName));
  source.exec(`PRAGMA foreign_keys=ON; BEGIN;
    INSERT INTO recipients(local_id,name,relationship) VALUES ('${id(10)}','Second','FAMILY');
    INSERT INTO events(local_id,anchor_recipient_id,title,event_type,original_day,original_month) VALUES ('${id(11)}','${id(10)}','Birthday','BIRTHDAY',1,1);
    INSERT INTO event_recipients(event_id,recipient_id) VALUES ('${id(11)}','${id(10)}');
    INSERT INTO event_occurrences(local_id,event_id,anchor_recipient_id,local_date) VALUES ('${id(12)}','${id(11)}','${id(10)}','2027-01-01');
    INSERT INTO occurrence_recipients(occurrence_id,recipient_id) VALUES ('${id(12)}','${id(10)}');
    INSERT INTO reminder_rules(local_id,event_id,days_before) VALUES ('${id(13)}','${id(11)}',1);
    INSERT INTO notification_schedules(occurrence_id,days_before,event_id,scheduled_at,local_notification_id,status) VALUES ('${id(12)}',1,'${id(11)}','2026-12-31T09:00:00Z','os-123','SCHEDULED');
    INSERT INTO gifts(local_id,recipient_id,name) VALUES ('${id(14)}','${id(10)}','Gift'); COMMIT;`);
  source.close();
  const reminder = {
    profile: guest2,
    operationId: 'reminder-recover',
    request: { date: '2027-01-01' },
    statements: [
      {
        sql: 'INSERT INTO profile.reminder_rules(local_id,event_id,days_before) VALUES(?,?,?)',
        params: [id(15), id(11), 3],
      },
    ],
  };
  const rejected = { ...reminder, operationId: 'reminder-rejected' };
  expect(
    await scheduleReminder(rejected, {
      ensureScheduled: async () => false,
      cancelScheduled: async () => true,
    }),
  ).toBe('rejected');
  let calls = 0;
  const scheduler = {
    ensureScheduled: async () => {
      calls++;
      if (calls === 1) throw new Error('unknown outcome');
      return true;
    },
    cancelScheduled: async () => true,
  };
  await expect(scheduleReminder(reminder, scheduler)).rejects.toThrow('unknown outcome');
  await reconcileReminders(scheduler);
  expect(await scheduleReminder(reminder, scheduler)).toBe('already-created');
  expect((await getTrialUsage()).reminder).toBe(1);
  expect((await linkGuestProfile('9007199254740993', guest2)).dbName).toBe(account.dbName);
  const freshGuest = await openGuestProfile();
  expect((await linkGuestProfile('9007199254740993', guest2)).dbName).toBe(account.dbName);
  expect((await openGuestProfile()).dbName).toBe(freshGuest.dbName);
  await expect(linkGuestProfile('999', guest2)).rejects.toThrow('another account');
  const db = new MockDatabaseSync(mockJoin(mockDirectory, account.dbName));
  expect(db.prepare('SELECT server_user_id FROM local_profile').get()?.server_user_id).toBe(
    '9007199254740993',
  );
  expect(db.prepare('SELECT count(*) AS count FROM recipients').get()?.count).toBe(3);
  expect(
    db.prepare('SELECT local_notification_id FROM notification_schedules').get()
      ?.local_notification_id,
  ).toBe('os-123');
  expect(db.prepare('SELECT count(*) AS count FROM gifts').get()?.count).toBe(1);
  expect(db.prepare('SELECT count(*) AS count FROM notification_schedules').get()?.count).toBe(1);
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  db.close();
});

test('event, idea and reminder trial boundaries, races and compensation', async () => {
  const profile = await openGuestProfile();
  const source = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  source.exec(
    `INSERT INTO recipients(local_id,name,relationship) VALUES ('${id(100)}','Seed','FRIEND')`,
  );
  source.close();
  const event = (n: number) =>
    guardedCreate({
      profile,
      kind: 'event',
      operationId: `e${n}`,
      statements: [
        {
          sql: "INSERT INTO profile.events(local_id,anchor_recipient_id,title,event_type,original_day,original_month) VALUES(?,?,'Event','BIRTHDAY',1,1)",
          params: [id(n), id(100)],
        },
        {
          sql: 'INSERT INTO profile.event_recipients(event_id,recipient_id) VALUES(?,?)',
          params: [id(n), id(100)],
        },
      ],
    });
  expect(await event(101)).toBe('created');
  expect(await event(101)).toBe('already-created');
  expect(await event(102)).toBe('created');
  expect((await Promise.all([event(103), event(104)])).sort()).toEqual([
    'created',
    'limit-reached',
  ]);
  expect(await event(105)).toBe('limit-reached');
  const idea = (n: number) =>
    guardedCreate({
      profile,
      kind: 'idea',
      operationId: `i${n}`,
      statements: [
        {
          sql: "INSERT INTO profile.gifts(local_id,recipient_id,name) VALUES(?,?,'Gift')",
          params: [id(n), id(100)],
        },
      ],
    });
  for (const n of [110, 111, 112, 113]) expect(await idea(n)).toBe('created');
  expect(await idea(110)).toBe('already-created');
  expect((await Promise.all([idea(114), idea(115)])).sort()).toEqual(['created', 'limit-reached']);
  expect(await idea(116)).toBe('limit-reached');
  const scheduler = { ensureScheduled: async () => true, cancelScheduled: async () => true };
  const reminder = (n: number, days: number) => ({
    profile,
    operationId: `rem${n}`,
    request: { days },
    statements: [
      {
        sql: 'INSERT INTO profile.reminder_rules(local_id,event_id,days_before) VALUES(?,?,?)',
        params: [id(n), id(101), days],
      },
    ],
  });
  const failed = reminder(120, 7);
  failed.statements.push({
    sql: 'INSERT INTO profile.reminder_rules(local_id,event_id,days_before) VALUES(?,?,?)',
    params: [id(120), id(101), 7],
  });
  await expect(scheduleReminder(failed, scheduler)).rejects.toThrow();
  expect((await getTrialUsage()).reminder).toBe(0);
  const uncancelled = { ...failed, operationId: 'uncancelled' };
  await expect(
    scheduleReminder(uncancelled, { ...scheduler, cancelScheduled: async () => false }),
  ).rejects.toThrow();
  // An uncertain OS cancellation retains a reservation and cannot silently spend it twice.
  expect((await getTrialUsage()).reminder).toBe(0);
  const registry = new MockDatabaseSync(mockJoin(mockDirectory, 'giftmate-installation.db'));
  expect(
    registry.prepare("SELECT state FROM operations WHERE operation_id='uncancelled'").get()?.state,
  ).toBe('pending');
  const unableToSchedule = {
    ...scheduler,
    ensureScheduled: async () => {
      throw new Error('unknown OS outcome');
    },
  };
  for (const [n, day] of [
    [125, 1],
    [126, 3],
  ]) {
    await expect(scheduleReminder(reminder(n, day), unableToSchedule)).rejects.toThrow(
      'unknown OS outcome',
    );
  }
  expect((await getTrialUsage()).reminder).toBe(0);
  expect(await scheduleReminder(reminder(121, 14), scheduler)).toBe('limit-reached');

  // Failure to cancel one reservation must not prevent cleanup of the other two.
  await expect(
    reconcileReminders({
      ...unableToSchedule,
      cancelScheduled: async (operationId) => operationId !== 'uncancelled',
    }),
  ).rejects.toThrow('Unresolved reminder schedules');
  expect(
    registry.prepare("SELECT operation_id FROM operations WHERE state='pending'").all(),
  ).toEqual([{ operation_id: 'uncancelled' }]);
  registry.close();
  await expect(reconcileReminders(scheduler)).resolves.toBeUndefined();
  for (const [n, days] of [
    [121, 14],
    [122, 3],
  ]) {
    expect(await scheduleReminder(reminder(n, days), scheduler)).toBe('created');
  }
  const contenders = [reminder(123, 0), reminder(124, 1)];
  const ensureScheduled = jest.fn(scheduler.ensureScheduled);
  const raceScheduler = { ...scheduler, ensureScheduled };
  const results = await Promise.all(
    contenders.map((input) => scheduleReminder(input, raceScheduler)),
  );
  expect([...results].sort()).toEqual(['created', 'limit-reached']);
  const winner = contenders[results.indexOf('created')];
  expect(await scheduleReminder(winner, raceScheduler)).toBe('already-created');
  expect(ensureScheduled).toHaveBeenCalledTimes(1);
  const profileDb = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  expect(profileDb.prepare('SELECT count(*) AS count FROM reminder_rules').get()?.count).toBe(3);
  profileDb.close();
  expect(await getTrialUsage()).toEqual({ recipient: 0, event: 3, idea: 5, reminder: 3 });
});

test('process crash during attached database transaction leaves no partial record or quota', async () => {
  const profile = await openGuestProfile();
  const registry = mockJoin(mockDirectory, 'giftmate-installation.db');
  const file = mockJoin(mockDirectory, profile.dbName);
  const script = `
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(process.argv[1]);
    db.exec("PRAGMA journal_mode=DELETE; PRAGMA foreign_keys=ON");
    db.prepare("ATTACH DATABASE ? AS profile").run(process.argv[2]);
    db.exec("PRAGMA profile.journal_mode=DELETE; BEGIN IMMEDIATE");
    db.prepare("INSERT INTO profile.recipients(local_id,name,relationship) VALUES(?,'Crash','FRIEND')").run(process.argv[3]);
    db.prepare("INSERT INTO operations(operation_id,kind,profile_id,state,charged) VALUES('crash-op','recipient',(SELECT id FROM profiles WHERE is_guest=1),'confirmed',1)").run();
    require('node:fs').writeSync(1, 'transaction-open');
    process.kill(process.pid, 'SIGKILL');
  `;
  const child = spawnSync(process.execPath, ['-e', script, registry, file, id(200)]);
  expect(child.error).toBeUndefined();
  expect(child.stdout.toString()).toBe('transaction-open');
  if (process.platform === 'win32') {
    expect(child.status).toEqual(expect.any(Number));
    expect(child.status).not.toBe(0);
  } else {
    expect(child.signal).toBe('SIGKILL');
  }
  expect((await getTrialUsage()).recipient).toBe(0);
  const db = new MockDatabaseSync(file);
  expect(db.prepare('SELECT count(*) AS count FROM recipients').get()?.count).toBe(0);
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  db.close();
});

test('account A and B reopen separate profiles while installation usage persists', async () => {
  const guestA = await openGuestProfile();
  expect(
    await guardedCreate({
      profile: guestA,
      kind: 'recipient',
      operationId: 'account-a-recipient',
      statements: [recipient(id(301))],
    }),
  ).toBe('created');
  const accountA = await linkGuestProfile('1001', guestA);
  const guestB = await openGuestProfile();
  expect(
    await guardedCreate({
      profile: guestB,
      kind: 'recipient',
      operationId: 'account-b-recipient',
      statements: [recipient(id(302))],
    }),
  ).toBe('created');
  const accountB = await linkGuestProfile('1002', guestB);
  expect(accountA.dbName).not.toBe(accountB.dbName);
  expect((await openAccountProfile('1001')).dbName).toBe(accountA.dbName);
  expect((await openAccountProfile('1002')).dbName).toBe(accountB.dbName);
  const dbA = new MockDatabaseSync(mockJoin(mockDirectory, accountA.dbName));
  const dbB = new MockDatabaseSync(mockJoin(mockDirectory, accountB.dbName));
  expect(
    dbA
      .prepare('SELECT CAST(local_id AS TEXT) AS local_id FROM recipients')
      .all()
      .map((row) => row.local_id),
  ).toEqual([id(301)]);
  expect(
    dbB
      .prepare('SELECT CAST(local_id AS TEXT) AS local_id FROM recipients')
      .all()
      .map((row) => row.local_id),
  ).toEqual([id(302)]);
  dbA.close();
  dbB.close();
  const nextGuest = await openGuestProfile();
  expect((await getTrialUsage()).recipient).toBe(2);
  expect(
    await guardedCreate({
      profile: nextGuest,
      kind: 'recipient',
      operationId: 'third-recipient',
      statements: [recipient(id(303))],
    }),
  ).toBe('limit-reached');
});

test('a registration with a reused server ID cannot inherit another account’s recipients', async () => {
  const id = '9007199254740993';
  const a = { email: 'a@example.test' };
  const b = { email: 'b@example.test' };
  const first = await linkGuestProfile(id, await openGuestProfile(), a);
  await guardedCreate({
    profile: first,
    kind: 'recipient',
    operationId: 'private-a',
    statements: [recipient('1')],
  });
  const guest = await openGuestProfile();
  const registration = { ...b, isRegistration: true };
  const second = await linkGuestProfile(id, guest, registration);
  expect(await listRecipientItems(second)).toEqual([]);
  expect(second.dbName).not.toBe(first.dbName);
  expect(await linkGuestProfile(id, guest, registration)).toEqual(second);
  await expect(linkGuestProfile(id, guest, a)).rejects.toThrow('another account');
  expect(await openAccountProfile(id, b.email)).toEqual(second);
  expect(await linkGuestProfile(id, await openGuestProfile(), a)).toEqual(first);
  expect(await listRecipientItems(first)).toHaveLength(1);
  expect(await openAccountProfile(id, 'B@EXAMPLE.TEST')).toEqual(second);
  expect(await listReminderProfiles()).toEqual(expect.arrayContaining([first, second]));
  await deleteLocalAccountProfile(second.ownerKey!, { cancelScheduled: async () => true });
  await expect(openAccountProfile(id, b.email)).rejects.toThrow('not found');
  expect(await listRecipientItems(await openAccountProfile(id, a.email))).toHaveLength(1);
});

test('new registrations skip legacy profiles even when the numeric ID matches', async () => {
  const legacy = await linkGuestProfile('5');
  const fresh = await linkGuestProfile('5', await openGuestProfile(), {
    email: 'new@example.test',
    isRegistration: true,
  });
  expect(fresh.dbName).not.toBe(legacy.dbName);
  expect(await openAccountProfile('5', 'new@example.test')).toEqual(fresh);
});

test('an existing session keeps its legacy file and a new registration cannot reuse it', async () => {
  const legacy = await linkGuestProfile('8');
  const email = 'returning@example.test';
  const upgraded = await openAccountProfile('8', email);
  expect(upgraded.dbName).toBe(legacy.dbName);
  expect(await linkGuestProfile('8', await openGuestProfile(), { email })).toEqual(upgraded);
  const guest = await openGuestProfile();
  const registration = { email, isRegistration: true };
  const fresh = await linkGuestProfile('8', guest, registration);
  expect(fresh.dbName).not.toBe(legacy.dbName);
  expect(await linkGuestProfile('8', guest, registration)).toEqual(fresh);
  expect(await openAccountProfile('8', email)).toEqual(fresh);
  expect(mockExistsSync(mockJoin(mockDirectory, legacy.dbName))).toBe(true);
});

test('colliding 64-bit IDs remap relationships and survive interrupted merge', async () => {
  const original = await openGuestProfile();
  const originalEventId = '9007199254740993';
  const eventOperation = (profile: LocalProfile, person: string) => ({
    profile,
    operationId: `${person}-event`,
    statements: [
      {
        sql: "INSERT INTO profile.events(local_id,anchor_recipient_id,title,event_type,original_day,original_month) VALUES(?,1,?,'BIRTHDAY',1,1)",
        params: [originalEventId, `${person} event`],
      },
      {
        sql: 'INSERT INTO profile.event_recipients(event_id,recipient_id) VALUES(?,1)',
        params: [originalEventId],
      },
    ],
  });
  const seed = async (profile: LocalProfile, person: string, osId: string) => {
    const db = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
    db.prepare("INSERT INTO recipients(local_id,name,relationship) VALUES(1,?,'FRIEND')").run(
      person,
    );
    expect(await guardedCreateEvent(eventOperation(profile, person))).toEqual({
      status: 'created',
      localId: originalEventId,
    });
    db.exec(`PRAGMA foreign_keys=ON; BEGIN;
      INSERT INTO event_occurrences(local_id,event_id,anchor_recipient_id,local_date)
        VALUES(9007199254740993,9007199254740993,1,'2027-01-01');
      INSERT INTO occurrence_recipients(occurrence_id,recipient_id) VALUES(9007199254740993,1);
      INSERT INTO reminder_rules(local_id,event_id,days_before) VALUES(9007199254740993,9007199254740993,1);
      INSERT INTO notification_schedules(occurrence_id,days_before,event_id,scheduled_at,local_notification_id,status)
        VALUES(9007199254740993,1,9007199254740993,'2026-12-31T09:00:00Z','${osId}','SCHEDULED');
      INSERT INTO gifts(local_id,recipient_id,occurrence_id,name) VALUES(9007199254740993,1,9007199254740993,'${person} gift');
      INSERT INTO expenses(local_id,gift_id,occurrence_id,expense_type,amount_x100,occurred_at) VALUES(9007199254740993,9007199254740993,9007199254740993,'GIFT',12345,'2027-01-01');
      INSERT INTO budgets(local_id,scope_type,occurrence_id,amount_x100) VALUES(9007199254740993,'EVENT',9007199254740993,54321);
      INSERT INTO occurrence_tasks(local_id,occurrence_id,gift_id,title) VALUES(9007199254740993,9007199254740993,9007199254740993,'${person} task'); COMMIT;`);
    db.close();
  };
  await seed(original, 'Account', 'os-account');
  const account = await linkGuestProfile('9007199254740993', original);
  const guest = await openGuestProfile();
  await seed(guest, 'Guest', 'os-guest');
  const extra = new MockDatabaseSync(mockJoin(mockDirectory, guest.dbName));
  extra.exec(
    "INSERT INTO recipients(local_id,name,relationship) VALUES(9007199254740995,'Large guest','FRIEND')",
  );
  extra.exec(
    "INSERT INTO recipients(local_id,name,relationship) VALUES(2,'Free key guest','FRIEND')",
  );
  extra.exec(
    "INSERT INTO ai_result_context VALUES('91',1,'QA',9007199254740993,'{}'); INSERT INTO ai_card_views VALUES(1,'91','83'); INSERT INTO ai_profile_proposals VALUES(1,'name','New');",
  );
  extra.close();
  mockShouldFailMergeCommit = true;
  await expect(linkGuestProfile('9007199254740993', guest)).rejects.toThrow(
    'injected merge commit failure',
  );
  expect((await openGuestProfile()).dbName).toBe(guest.dbName);
  const interrupted = new MockDatabaseSync(mockJoin(mockDirectory, account.dbName));
  expect(interrupted.prepare('SELECT count(*) AS count FROM recipients').get()?.count).toBe(1);
  expect(interrupted.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  interrupted.close();
  expect((await linkGuestProfile('9007199254740993', guest)).dbName).toBe(account.dbName);
  expect((await linkGuestProfile('9007199254740993', guest)).dbName).toBe(account.dbName);
  const db = new MockDatabaseSync(mockJoin(mockDirectory, account.dbName));
  expect(
    db
      .prepare(
        `SELECT r.name FROM ai_result_context c
    JOIN recipients r ON r.local_id=c.recipient_id JOIN event_occurrences o ON o.local_id=c.occurrence_id AND o.anchor_recipient_id=r.local_id
    JOIN ai_card_views v ON v.recipient_id=r.local_id AND v.request_id=c.request_id
    JOIN ai_profile_proposals p ON p.recipient_id=r.local_id WHERE c.request_id='91'`,
      )
      .all(),
  ).toEqual([{ name: 'Guest' }]);
  const rows = db
    .prepare(
      `SELECT r.name, g.name AS gift, e.title, ns.local_notification_id,
      CAST(r.local_id AS TEXT) AS recipient_id, CAST(e.local_id AS TEXT) AS event_id,
        ex.amount_x100, b.amount_x100 AS budget, task.title AS task
    FROM recipients r JOIN gifts g ON g.recipient_id=r.local_id
    JOIN event_recipients er ON er.recipient_id=r.local_id
    JOIN events e ON e.local_id=er.event_id AND e.anchor_recipient_id=r.local_id
    JOIN event_occurrences o ON o.event_id=e.local_id AND o.anchor_recipient_id=r.local_id AND g.occurrence_id=o.local_id
    JOIN expenses ex ON ex.gift_id=g.local_id AND ex.occurrence_id=o.local_id
    JOIN budgets b ON b.occurrence_id=o.local_id
    JOIN occurrence_tasks task ON task.gift_id=g.local_id AND task.occurrence_id=o.local_id
    JOIN occurrence_recipients ore ON ore.occurrence_id=o.local_id AND ore.recipient_id=r.local_id
    JOIN reminder_rules rr ON rr.event_id=e.local_id
    JOIN notification_schedules ns ON ns.event_id=e.local_id AND ns.occurrence_id=o.local_id AND ns.days_before=rr.days_before
    ORDER BY r.name`,
    )
    .all();
  expect(rows).toHaveLength(2);
  expect(
    rows.map(({ name, gift, title, local_notification_id: notificationId }) => ({
      name,
      gift,
      title,
      local_notification_id: notificationId,
    })),
  ).toEqual([
    {
      name: 'Account',
      gift: 'Account gift',
      title: 'Account event',
      local_notification_id: 'os-account',
    },
    { name: 'Guest', gift: 'Guest gift', title: 'Guest event', local_notification_id: 'os-guest' },
  ]);
  expect(
    rows.map(({ amount_x100: amount, budget, task }) => ({ amount_x100: amount, budget, task })),
  ).toEqual([
    { amount_x100: 12345, budget: 54321, task: 'Account task' },
    { amount_x100: 12345, budget: 54321, task: 'Guest task' },
  ]);
  expect(
    db.prepare("SELECT CAST(local_id AS TEXT) AS id FROM recipients WHERE name='Large guest'").get()
      ?.id,
  ).toBe('9007199254740995');
  expect(
    db
      .prepare("SELECT CAST(local_id AS TEXT) AS id FROM recipients WHERE name='Free key guest'")
      .get()?.id,
  ).toBe('2');
  expect(rows[0].event_id).toBe('9007199254740993');
  expect(rows[0].recipient_id).not.toBe(rows[1].recipient_id);
  expect(rows[0].event_id).not.toBe(rows[1].event_id);
  expect(await guardedCreateEvent(eventOperation(account, 'Account'))).toEqual({
    status: 'already-created',
    localId: originalEventId,
  });
  expect(await guardedCreateEvent(eventOperation(account, 'Guest'))).toEqual({
    status: 'already-created',
    localId: rows[1].event_id,
  });
  expect((await getTrialUsage()).event).toBe(2);
  expect(db.prepare('SELECT count(*) AS count FROM events').get()?.count).toBe(2);
  expect(db.prepare('SELECT count(*) AS count FROM notification_schedules').get()?.count).toBe(2);
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  db.close();
});

const draft: Idea = {
  name: 'Hoa',
  recipientId: '1',
  occurrenceId: null,
  category: 'Trang trí',
  estimated: '9007199254740993,01',
  url: 'https://example.com/gift',
  note: '',
};
const cost: ExpenseInput = {
  type: 'GIFT',
  amount: '12,50',
  currency: 'USD',
  date: '2027-01-02',
  description: '',
  isCounted: true,
};

test('gift trial charges only new ideas and preserves them when the same device links to Free', async () => {
  const guest = await openGuestProfile();
  await createRecipient(
    guest,
    {
      name: 'Linh',
      relationship: 'OTHER',
      ageGroup: null,
      birthDay: '1',
      birthMonth: '1',
      birthYear: '2000',
      likes: [],
      avoids: [],
      notes: '',
    },
    'friend',
  );
  for (let n = 0; n < 5; n++) {
    expect(await createIdea(guest, 'idea' + n, { ...draft, name: 'Quà ' + n })).toBe('created');
  }
  expect(await createIdea(guest, 'idea0', draft)).toBe('already-created');
  await editIdea(guest, '1', { ...draft, name: 'Đã sửa' });
  await archiveGift(guest, '2');
  expect(await createIdea(guest, 'sixth', draft)).toBe('limit-reached');
  expect((await getTrialUsage()).idea).toBe(5);
  expect(() => updateGiftStatus(guest, '1', 'GIVEN', cost.date)).toThrow('đăng nhập');
  expect(() => saveExpense(guest, '1', 'cost', cost)).toThrow('đăng nhập');
  expect(() => findDuplicateGifts(guest, '1', 'Hoa', '')).toThrow('đăng nhập');
  await linkGuestProfile('101', guest);
  const account = await openAccountProfile('101');
  const { gifts } = await loadGiftBook(account);
  expect(gifts).toHaveLength(4);
  expect(gifts.find((g) => g.id === '1')).toMatchObject({
    name: 'Đã sửa',
    estimatedX100: '900719925474099301',
  });
  expect(await createIdea(account, 'sixth', draft)).toBe('created');
  expect((await getTrialUsage()).idea).toBe(5);
  expect((await loadGiftBook(await openGuestProfile())).gifts).toEqual([]);
  await expect(loadGiftBook(guest)).rejects.toThrow();
});

test('collection recording requires an account and history uses actual gift prices per currency', async () => {
  const guest = await openGuestProfile();
  await createRecipient(
    guest,
    {
      name: 'Linh',
      relationship: 'OTHER',
      ageGroup: null,
      birthDay: '1',
      birthMonth: '1',
      birthYear: '2000',
      likes: [],
      avoids: [],
      notes: '',
    },
    'recipient',
  );
  await createIdea(guest, 'idea', { ...draft, estimated: '100000' });
  const given = {
    recipientId: '1',
    occurrenceId: null,
    name: 'Hoa',
    givenOn: cost.date,
    amountVnd: 150000,
    extraVnd: 20000,
    reaction: null,
    note: null,
  };
  await expect(createGivenGift(guest, given)).rejects.toThrow('đăng nhập');
  const purchase = { to: 'PURCHASED' as const, date: cost.date, amountVnd: 150000 };
  await expect(transitionGift(guest, '1', purchase)).rejects.toThrow('đăng nhập');
  expect((await loadGiftBook(guest)).gifts).toMatchObject([{ status: 'IDEA' }]);
  expect((await getTrialUsage()).idea).toBe(1);

  const account = await linkGuestProfile('109', guest);
  await saveExpense(account, '1', 'usd', cost);
  await expect(transitionGift(account, '1', purchase)).rejects.toThrow();
  await transitionGift(account, '1', { to: 'SELECTED', date: cost.date });
  await transitionGift(account, '1', purchase);
  await transitionGift(account, '1', purchase);
  await transitionGift(account, '1', { to: 'GIVEN', date: cost.date });
  await createGivenGift(account, { ...given, amountVnd: null }, 'no-price', true);
  const history = await listGivenGifts(account, '1');
  expect(history).toMatchObject([
    { pricesByCurrency: {} },
    { pricesByCurrency: { VND: '15000000', USD: '1250' } },
  ]);
});

test('purchase, retries, duplicate matches and expense edits agree with SQLite spend views', async () => {
  const account = await linkGuestProfile('102');
  const db = new MockDatabaseSync(mockJoin(mockDirectory, account.dbName));
  try {
    db.exec('PRAGMA foreign_keys=ON');
    db.exec(
      readFileSync(
        mockJoin(
          __dirname,
          '../../../../backend/src/main/resources/db/test-data/14-chi-phi-local.sql',
        ),
        'utf8',
      ),
    );
    const annual = () =>
      db
        .prepare(
          'SELECT scope_year,currency,actual_spend_x100 FROM v_annual_spend ORDER BY scope_year,currency',
        )
        .all();
    const occasion = () =>
      db
        .prepare(
          'SELECT CAST(occurrence_id AS TEXT) id,currency,actual_spend_x100 FROM v_occurrence_spend ORDER BY currency',
        )
        .all();
    const large = '9007199254740993';
    expect(annual()).toEqual([
      { scope_year: 2026, currency: 'USD', actual_spend_x100: 12500 },
      { scope_year: 2026, currency: 'VND', actual_spend_x100: 25000000 },
      { scope_year: 2027, currency: 'VND', actual_spend_x100: 3000000 },
    ]);
    await createIdea(account, 'no-occasion', { ...draft, recipientId: large, name: 'Quà rời' });
    const looseGift = (await loadGiftBook(account)).gifts.find((g) => g.name === 'Quà rời');
    if (!looseGift) throw new Error('Missing loose gift');
    await saveExpense(account, looseGift.id, 'chosen-occasion', { ...cost, occurrenceId: large });
    const chosen = (await loadExpenses(account, looseGift.id)).expenses[0];
    expect(chosen.occurrenceId).toBe(large);
    expect(occasion()[0].actual_spend_x100).toBe(13750);
    await archiveGift(account, looseGift.id);
    const before = occasion();
    expect(before).toEqual([
      { id: large, currency: 'USD', actual_spend_x100: 12500 },
      { id: large, currency: 'VND', actual_spend_x100: 28000000 },
    ]);
    await expect(
      createIdea(account, 'wrong', { ...draft, recipientId: '2', occurrenceId: large }),
    ).rejects.toThrow();
    await createIdea(account, 'new', { ...draft, recipientId: large, occurrenceId: large });
    const gift = (await loadGiftBook(account)).gifts.find((g) => g.status === 'IDEA');
    if (!gift) throw new Error('Missing gift');
    expect(gift.recipientId).toBe(large);
    expect(gift.occurrenceId).toBe(large);
    expect(displayAmount(gift.estimatedX100 ?? '0')).toBe('9007199254740993,01');
    await expect(updateGiftStatus(account, gift.id, 'GIVEN', cost.date)).rejects.toThrow();
    expect((await loadGiftBook(account)).gifts.find((g) => g.id === gift.id)?.status).toBe('IDEA');
    await updateGiftStatus(account, gift.id, 'SELECTED', '');
    await expect(updateGiftStatus(account, gift.id, 'PURCHASED', '2027-02-30')).rejects.toThrow();
    expect((await loadExpenses(account, gift.id)).expenses).toHaveLength(0);
    const buy = () =>
      updateGiftStatus(account, gift.id, 'PURCHASED', cost.date, { key: 'buy', expense: cost });
    await Promise.all([buy(), buy()]);
    const recorded = await loadExpenses(account, gift.id);
    expect(recorded.expenses).toHaveLength(1);
    expect(recorded.totals).toEqual([{ currency: 'USD', amountX100: '1250' }]);
    expect(occasion()[0].actual_spend_x100).toBe(13750);
    await saveExpense(account, gift.id, 'edit', { ...cost, amount: '20' }, recorded.expenses[0].id);
    await saveExpense(account, gift.id, 'buy', cost);
    expect(occasion()[0].actual_spend_x100).toBe(14500);
    await saveExpense(
      account,
      gift.id,
      'edit',
      { ...cost, isCounted: false },
      recorded.expenses[0].id,
    );
    expect(occasion()).toEqual(before);
    await archiveExpense(account, gift.id, recorded.expenses[0].id);
    expect((await loadExpenses(account, gift.id)).expenses).toHaveLength(0);
    await saveExpense(account, gift.id, 'second', cost);
    expect(await findDuplicateGifts(account, large, '  HOA  ', 'trang trí')).toEqual([
      { name: 'Hoa', givenOn: '2027-01-01' },
    ]);
    expect(await findDuplicateGifts(account, '2', 'Hoa', '')).toEqual([]);
    expect(await findDuplicateGifts(account, large, 'Hoa', 'Khác')).toEqual([]);
    await updateGiftStatus(account, gift.id, 'GIVEN', cost.date);
    expect(await findDuplicateGifts(account, large, 'Hoa', '')).toHaveLength(2);
    await updateGiftStatus(account, gift.id, 'RETURNED', '');
    expect(occasion()).toEqual(before);
    expect(annual()).toHaveLength(3);
    await archiveGift(account, '1');
    expect(annual()).toEqual([]);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally {
    db.close();
  }
});

test('local transition choices agree with every edge enforced by the SQLite trigger', async () => {
  const account = await linkGuestProfile('105');
  await createRecipient(
    account,
    {
      name: 'Mai',
      relationship: 'OTHER',
      ageGroup: null,
      birthDay: '1',
      birthMonth: '1',
      birthYear: '2000',
      likes: [],
      avoids: [],
      notes: '',
    },
    'recipient',
  );
  const db = new MockDatabaseSync(mockJoin(mockDirectory, account.dbName));
  try {
    const statuses = Object.keys(NEXT_STATUS) as GiftStatus[];
    for (const from of statuses) {
      for (const to of statuses) {
        db.exec('SAVEPOINT transition_test');
        db.prepare(
          "INSERT INTO gifts(local_id,recipient_id,name,status,purchased_on) VALUES(1,1,'Gift',?,'2027-01-01')",
        ).run(from);
        const transition = () => db.prepare('UPDATE gifts SET status=? WHERE local_id=1').run(to);
        if (from === to || NEXT_STATUS[from].includes(to)) expect(transition).not.toThrow();
        else expect(transition).toThrow();
        db.exec('ROLLBACK TO transition_test; RELEASE transition_test');
      }
    }
  } finally {
    db.close();
  }
});
function seedEventRecipients(db: MockDatabaseSync) {
  const f = event12Fixture;
  db.prepare("INSERT INTO recipients(local_id,name,relationship) VALUES(?,?,'FRIEND')").run(
    f.recipient_id,
    'Linh',
  );
  db.prepare("INSERT INTO recipients(local_id,name,relationship) VALUES(?,?,'FRIEND')").run(
    '9007199254741000',
    'Ngọc',
  );
  const sequence = db.prepare('INSERT INTO sqlite_sequence(name,seq) VALUES(?,CAST(? AS INTEGER))');
  sequence.run('events', (BigInt(f.event_id) - 1n).toString());
  sequence.run('event_occurrences', (BigInt(f.occurrence_id) - 1n).toString());
}

const eventDraft: EventDraft = {
  title: 'Sinh nhật Linh',
  eventType: 'BIRTHDAY',
  recipientIds: [event12Fixture.recipient_id, '9007199254741000'],
  primaryRecipientId: event12Fixture.recipient_id,
  calendarType: 'SOLAR',
  day: 20,
  month: 12,
  year: 2026,
  isLeapMonth: false,
  isRecurring: false,
  leapDayPolicy: null,
  endDate: null,
  defaultBudget: null,
  notes: '',
};

test('G06 giữ dịp, lịch nhắc và quà từ Khách sang Free, chỉ tính một khoản khi mua rồi tặng', async () => {
  const guest = await openGuestProfile();
  await createRecipient(
    guest,
    {
      name: 'Linh',
      relationship: 'FRIEND',
      ageGroup: null,
      birthDay: '20',
      birthMonth: '12',
      birthYear: '2000',
      likes: ['Đọc sách'],
      avoids: [],
      notes: '',
    },
    'g06-person',
  );
  await createEvent(
    guest,
    {
      ...eventDraft,
      recipientIds: ['1'],
      primaryRecipientId: '1',
      defaultBudget: 500000,
    },
    'g06-event',
    '2026-12-01',
  );
  const [event] = await listOccurrencesBetween(guest, '2026-12-20', '2026-12-20');
  const scheduled = new Set<string>();
  await saveReminderRules(
    guest,
    event.eventId,
    [{ daysBefore: 1, reminderTime: '09:00', isEnabled: true }],
    {
      now: new Date('2026-12-15T00:00:00Z'),
      scheduler: {
        async ensureScheduled(key) {
          scheduled.add(key);
          return true;
        },
        async cancelScheduled(key) {
          scheduled.delete(key);
          return true;
        },
      },
    },
  );
  expect(scheduled.size).toBe(1);
  await createCollectionIdea(
    guest,
    {
      recipientId: '1',
      occurrenceId: event.id,
      name: 'Sách',
      category: null,
      estimatedVnd: 500000,
      productUrl: null,
      note: null,
    },
    'g06-idea',
  );
  const usage = { recipient: 1, event: 1, reminder: 1, idea: 1 };
  expect(await getTrialUsage()).toEqual(usage);
  const account = await linkGuestProfile('106', guest);
  const [gift] = (await loadGiftBook(account)).gifts;
  const date = '2026-12-20';
  await transitionGift(account, gift.id, { to: 'SELECTED', date });
  const purchase = { to: 'PURCHASED' as const, date, amountVnd: 450000 };
  await transitionGift(account, gift.id, purchase);
  await transitionGift(account, gift.id, purchase);
  await transitionGift(account, gift.id, { to: 'GIVEN', date });
  const reopened = await openAccountProfile('106');
  expect(await listGivenGifts(reopened, '1')).toMatchObject([
    { pricesByCurrency: { VND: '45000000' } },
  ]);
  expect(
    await queryFirst(
      reopened,
      "SELECT actual_spend_x100 FROM v_occurrence_spend WHERE occurrence_id=? AND currency='VND'",
      [event.id],
    ),
  ).toEqual({ actual_spend_x100: 45000000 });
  expect(
    await queryFirst(
      reopened,
      "SELECT actual_spend_x100 FROM v_annual_spend WHERE scope_year=2026 AND currency='VND'",
    ),
  ).toEqual({ actual_spend_x100: 45000000 });
  expect(
    await queryFirst(
      reopened,
      'SELECT local_notification_id FROM notification_schedules WHERE occurrence_id=?',
      [event.id],
    ),
  ).toEqual({ local_notification_id: [...scheduled][0] });
  expect(await getTrialUsage()).toEqual(usage);
}, 60000);

test('M13: moving an annual event does not rewrite or regenerate history on calendar reads', async () => {
  const profile = await openGuestProfile();
  const db = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  seedEventRecipients(db);
  db.close();
  const draft = { ...eventDraft, isRecurring: true, year: null, month: 3 };
  const date = jest.spyOn(eventDates, 'todayVn').mockReturnValue('2026-06-01');
  try {
    await createEvent(profile, draft, 'annual-13');
  } finally {
    date.mockRestore();
  }
  const { event_id: id } = event12Fixture;
  const past = await listOccurrencesBetween(profile, '2026-01-01', '2026-05-31');
  expect(past.map((o) => o.date)).toEqual(['2026-03-20']);
  await updateEvent(profile, id, { ...draft, month: 4 }, '2026-06-01');
  expect(await listOccurrencesBetween(profile, '2026-01-01', '2026-05-31')).toEqual(past);
  expect(
    (await listOccurrencesBetween(profile, '2027-01-01', '2027-12-31')).map((o) => o.date),
  ).toEqual(['2027-04-20']);
  const [next] = await listOccurrencesInMonth(profile, 2027, 4);
  await updateEvent(profile, id, { ...draft, month: 12 }, '2026-06-01');
  expect(await listOccurrencesInMonth(profile, 2026, 12)).toMatchObject([{ id: next.id }]);
  await updateEvent(profile, id, { ...draft, month: 1 }, '2026-06-01');
  expect(await listOccurrencesInMonth(profile, 2027, 1)).toMatchObject([{ id: next.id }]);
  expect(await listOccurrencesInMonth(profile, 2026, 12)).toEqual([]);
}, 60000);

test('M13: move across months and years keeps IDs, tasks and only the latest local alarm', async () => {
  const profile = await openGuestProfile();
  const db = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  seedEventRecipients(db);
  db.close();
  const f = event12Fixture;
  const draft = { ...eventDraft, month: 11, year: 2032 };
  await createEvent(profile, draft, 'move-13');
  const linked = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  linked
    .prepare(
      "INSERT INTO occurrence_tasks(occurrence_id,title,due_on) VALUES(?,'Quà','2032-11-20')",
    )
    .run(f.occurrence_id);
  linked
    .prepare(
      "INSERT INTO occurrence_tasks(occurrence_id,title,due_on) VALUES(?,'Riêng','2032-11-10')",
    )
    .run(f.occurrence_id);
  linked.prepare("UPDATE events SET timezone='Asia/Tokyo' WHERE local_id=?").run(f.event_id);
  linked.close();
  const alarms = new Map<string, string>();
  const add = jest
    .spyOn(notificationScheduler, 'ensureScheduled')
    .mockImplementation(async (key, req) => {
      alarms.set(key, (req as { fireAt: string }).fireAt);
      return true;
    });
  const cancel = jest
    .spyOn(notificationScheduler, 'cancelScheduled')
    .mockImplementation(async (key) => {
      alarms.delete(key);
      return true;
    });
  try {
    await saveReminderRules(profile, f.event_id, [
      { daysBefore: 1, reminderTime: '08:00', isEnabled: true },
    ]);
    const usage = await getTrialUsage();
    for (const next of [
      { ...draft, day: 21 },
      { ...draft, month: 12 },
      { ...draft, year: 2033, month: 1, day: 1 },
    ]) {
      await updateEvent(profile, f.event_id, next);
      expect(alarms.size).toBe(1);
    }
    expect([...alarms.values()]).toEqual(['2032-12-30T23:00:00.000Z']);
    const reopened = await openGuestProfile();
    expect(await listOccurrencesBetween(reopened, '2032-11-01', '2032-12-31')).toEqual([]);
    expect(await listOccurrencesInMonth(reopened, 2033, 1)).toMatchObject([
      { id: f.occurrence_id, date: '2033-01-01' },
    ]);
    expect((await listTasks(reopened, f.occurrence_id)).map((t) => t.dueOn).sort()).toEqual([
      '2032-11-10',
      '2033-01-01',
    ]);
    await updateEvent(reopened, f.event_id, { ...draft, year: 2020 });
    expect(alarms.size).toBe(0);
    add.mockResolvedValueOnce(false);
    expect(await updateEvent(reopened, f.event_id, { ...draft, day: 19 })).toMatchObject({
      isReminderSynced: false,
    });
    expect(alarms.size).toBe(0);
    expect(await listReminderRules(reopened, f.event_id)).toMatchObject([{ hasSyncIssue: true }]);
    await updateEvent(reopened, f.event_id, draft);
    expect((await listReminderRules(reopened, f.event_id))[0].hasSyncIssue).toBeFalsy();
    expect(alarms.size).toBe(1);
    cancel.mockResolvedValueOnce(false);
    expect(await updateEvent(reopened, f.event_id, { ...draft, day: 21 })).toMatchObject({
      isReminderSynced: false,
    });
    expect(alarms.size).toBe(1);
    await deleteEvent(reopened, f.event_id, 'ALL', null);
    expect(alarms.size).toBe(0);
    expect(await getTrialUsage()).toEqual(usage);
  } finally {
    add.mockRestore();
    cancel.mockRestore();
  }
}, 60000);

test('event created offline keeps all 64-bit links when changing the date and retries the same result', async () => {
  const profile = await openGuestProfile();
  const f = event12Fixture;
  let db = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  seedEventRecipients(db);
  db.close();
  await expect(
    createEvent(profile, { ...eventDraft, recipientIds: [] }, 'bad-event'),
  ).rejects.toThrow();
  expect((await getTrialUsage()).event).toBe(0);
  await expect(createEvent(profile, eventDraft, 'event12', '2026-12-01')).resolves.toEqual({
    status: 'created',
    eventId: f.event_id,
  });
  await createEvent(profile, { ...eventDraft, title: 'Dịp khác' }, 'other-event', '2026-12-01');
  await expect(createEvent(profile, eventDraft, 'event12', '2026-12-01')).resolves.toEqual({
    status: 'created',
    eventId: f.event_id,
  });
  expect(await getTrialUsage()).toMatchObject({ event: 2, reminder: 0 });

  db = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  db.prepare("INSERT INTO gifts(recipient_id,occurrence_id,name) VALUES(?,?,'Quà mẫu')").run(
    f.recipient_id,
    f.occurrence_id,
  );
  db.prepare(
    "INSERT INTO budgets(scope_type,occurrence_id,amount_x100) VALUES('EVENT',?,50000000)",
  ).run(f.occurrence_id);
  db.close();
  await updateEvent(profile, f.event_id, { ...eventDraft, day: 25 }, '2026-12-01');
  const calendar = await listOccurrencesBetween(profile, '2026-12-25', '2026-12-25');
  expect(calendar).toHaveLength(1);
  expect(calendar[0]).toMatchObject({
    id: f.occurrence_id,
    eventId: f.event_id,
    date: '2026-12-25',
    timezone: f.timezone,
  });
  expect(calendar[0].recipientNames).toEqual(expect.arrayContaining(['Linh', 'Ngọc']));
  db = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  expect(db.prepare('SELECT CAST(occurrence_id AS TEXT) AS id FROM gifts').get()?.id).toBe(
    f.occurrence_id,
  );
  expect(db.prepare('SELECT CAST(occurrence_id AS TEXT) AS id FROM budgets').get()?.id).toBe(
    f.occurrence_id,
  );
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  db.close();
}, 60000);

test('M07: sự kiện một lần đã qua không được tạo nhưng vẫn sửa được, không trừ thêm lượt Khách', async () => {
  const profile = await openGuestProfile();
  const db = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  seedEventRecipients(db);
  db.close();
  await expect(createEvent(profile, eventDraft, 'past', '2026-12-21')).rejects.toThrow();
  expect((await getTrialUsage()).event).toBe(0);
  expect(await queryFirst(profile, 'SELECT count(*) AS total FROM events')).toEqual({ total: 0 });
  await expect(createEvent(profile, eventDraft, 'today', '2026-12-20')).resolves.toMatchObject({
    status: 'created',
  });
  const [event] = await listOccurrencesBetween(profile, '2026-12-20', '2026-12-20');
  await updateEvent(
    profile,
    event.eventId,
    { ...eventDraft, title: 'Đổi tên', day: 19 },
    '2026-12-21',
  );
  expect((await getTrialUsage()).event).toBe(1);
  expect(await listOccurrencesBetween(profile, '2026-12-01', '2026-12-31')).toMatchObject([
    { id: event.id, title: 'Đổi tên', date: '2026-12-19' },
  ]);
  await expect(
    createEvent(
      profile,
      { ...eventDraft, title: 'Sinh nhật gốc cũ', year: 1990, isRecurring: true },
      'birthday',
      '2026-12-21',
    ),
  ).resolves.toMatchObject({ status: 'created' });
}, 60000);

test('M06: danh sách nhiều năm không có ngày đã qua, lần đã xóa hoặc lần trùng', async () => {
  const profile = await openGuestProfile();
  const db = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  seedEventRecipients(db);
  db.close();
  await createEvent(profile, { ...eventDraft, isRecurring: true }, 'yearly', '2026-12-01');
  await createEvent(profile, { ...eventDraft, title: 'Tiệc', day: 28 }, 'once', '2026-12-01');
  const dates = async (to: string) =>
    (await listOccurrencesBetween(profile, '2026-12-28', to)).map((item) => item.date);
  expect(await dates('2027-12-31')).toEqual(['2026-12-28', '2027-12-20']);
  expect(await dates('2028-12-31')).toEqual(['2026-12-28', '2027-12-20', '2028-12-20']);
  const [, next] = await listOccurrencesBetween(profile, '2026-12-28', '2028-12-31');
  await deleteEvent(profile, next.eventId, 'THIS', next.id);
  expect(await dates('2028-12-31')).toEqual(['2026-12-28', '2028-12-20']);
}, 60000);

test('M05: sửa tổng giá khi tặng không cộng trùng món quà có nhiều khoản tiền quà', async () => {
  const account = await linkGuestProfile('178');
  const db = new MockDatabaseSync(mockJoin(mockDirectory, account.dbName));
  try {
    db.exec("INSERT INTO recipients(local_id,name,relationship) VALUES(1,'Linh','FRIEND')");
    const date = '2026-12-20';
    await createCollectionIdea(account, {
      recipientId: '1',
      occurrenceId: null,
      name: 'Sách',
      category: null,
      estimatedVnd: 500000,
      productUrl: null,
      note: null,
    });
    await transitionGift(account, '1', { to: 'SELECTED', date });
    await transitionGift(account, '1', { to: 'PURCHASED', date, amountVnd: 300000 });
    await saveExpense(account, '1', 'second', {
      amount: '200000',
      currency: 'VND',
      date,
      type: 'GIFT',
      description: '',
      isCounted: true,
    });
    expect(await getGift(account, '1')).toMatchObject({
      actualAmountX100: 50000000,
      hasForeignPrice: 0,
    });
    await expect(
      transitionGift(account, '1', { to: 'GIVEN', date, amountVnd: 100000 }),
    ).rejects.toBeInstanceOf(SplitExpenseError);
    expect(await getGift(account, '1')).toMatchObject({
      status: 'PURCHASED',
      actualAmountX100: 50000000,
    });
    await transitionGift(account, '1', { to: 'GIVEN', date, amountVnd: 450000 });
    expect(await getGift(account, '1')).toMatchObject({
      status: 'GIVEN',
      actualAmountX100: 45000000,
    });
    expect(
      await queryFirst(
        account,
        "SELECT actual_spend_x100 FROM v_annual_spend WHERE scope_year=2026 AND currency='VND'",
      ),
    ).toEqual({ actual_spend_x100: 45000000 });
  } finally {
    db.close();
  }
}, 60000);

test('M05: mua từ Sổ quà điều chỉnh khoản đã ghi, không cộng hai lần', async () => {
  const account = await linkGuestProfile('178');
  const db = new MockDatabaseSync(mockJoin(mockDirectory, account.dbName));
  try {
    db.exec("INSERT INTO recipients(local_id,name,relationship) VALUES(1,'Linh','FRIEND')");
    const date = '2026-12-20';
    const price = (amount: string, currency = 'VND') => ({
      amount,
      currency,
      date,
      type: 'GIFT' as const,
      description: '',
      isCounted: true,
    });
    const addSelected = (id: number) =>
      db.exec(
        `INSERT INTO gifts(local_id,recipient_id,name,status,estimated_amount_x100) VALUES(${id},1,'Quà ${id}','SELECTED',50000000)`,
      );
    const amounts = async (id: string) =>
      (await loadExpenses(account, id)).expenses
        .map((e) => `${e.id}:${e.amountX100} ${e.currency}`)
        .sort();
    const buy = (id: string, amount: string, currency?: string) =>
      updateGiftStatus(account, id, 'PURCHASED', date, {
        key: `buy-${id}`,
        expense: price(amount, currency),
      });

    // Chưa có khoản chi: ghi một khoản, chuyển sang đã tặng không ghi thêm.
    addSelected(1);
    await buy('1', '450000');
    await updateGiftStatus(account, '1', 'GIVEN', date);
    expect(await amounts('1')).toEqual(['1:45000000 VND']);

    // Đã có hai khoản: giữ nguyên tổng, giảm tổng, rồi từ chối tổng quá nhỏ.
    for (const id of ['2', '3', '4']) {
      addSelected(Number(id));
      await saveExpense(account, id, `a-${id}`, price('300000'));
      await saveExpense(account, id, `b-${id}`, price('200000'));
    }
    await buy('2', '500000');
    expect(await amounts('2')).toEqual(['2:30000000 VND', '3:20000000 VND']);
    await buy('3', '450000');
    expect(await amounts('3')).toEqual(['4:25000000 VND', '5:20000000 VND']);
    await expect(buy('4', '100000')).rejects.toThrow('nhiều khoản chi');
    expect((await getGift(account, '4'))?.status).toBe('SELECTED');
    expect(await amounts('4')).toEqual(['6:30000000 VND', '7:20000000 VND']);

    // Ngoại tệ điều chỉnh trong cùng loại tiền.
    addSelected(5);
    await saveExpense(account, '5', 'usd', price('12,50', 'USD'));
    await buy('5', '20', 'USD');
    expect(await amounts('5')).toEqual(['8:2000 USD']);
    expect(
      db.prepare('SELECT currency, actual_spend_x100 AS total FROM v_annual_spend').all(),
    ).toEqual(
      expect.arrayContaining([
        { currency: 'USD', total: 2000 },
        { currency: 'VND', total: 45000000 + 50000000 + 45000000 + 50000000 },
      ]),
    );
  } finally {
    db.close();
  }
}, 60000);

test('a distant leap-day occurrence is generated once and retains its linked ID when moved', async () => {
  const profile = await openGuestProfile();
  const f = event12Fixture;
  const db = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  seedEventRecipients(db);
  db.close();
  const leapDraft: EventDraft = {
    ...eventDraft,
    day: 29,
    month: 2,
    year: null,
    isRecurring: true,
    leapDayPolicy: 'FEB28',
  };
  const today = jest.spyOn(eventDates, 'todayVn').mockReturnValueOnce('2026-12-01');
  try {
    await createEvent(profile, leapDraft, 'leap-day');
  } finally {
    today.mockRestore();
  }

  const calendar = await listOccurrencesInMonth(profile, 2028, 2);
  expect(calendar).toHaveLength(1);
  const [occurrence] = calendar;
  expect(occurrence).toMatchObject({
    eventId: f.event_id,
    date: '2028-02-29',
    timezone: f.timezone,
  });
  expect(occurrence.recipientNames).toEqual(expect.arrayContaining(['Linh', 'Ngọc']));

  const reopened = await openGuestProfile();
  expect(await listOccurrencesInMonth(reopened, 2028, 2)).toEqual(calendar);
  expect(await listOccurrencesBetween(reopened, '2028-02-29', '2028-03-01')).toEqual(calendar);
  const linked = new MockDatabaseSync(mockJoin(mockDirectory, reopened.dbName));
  linked
    .prepare("INSERT INTO gifts(recipient_id,occurrence_id,name) VALUES(?,?,'Quà mẫu')")
    .run(f.recipient_id, occurrence.id);
  linked.close();

  await updateEvent(reopened, f.event_id, { ...leapDraft, day: 28 }, '2026-12-01');
  expect(await listOccurrencesInMonth(reopened, 2028, 2)).toEqual([
    expect.objectContaining({ id: occurrence.id, date: '2028-02-28' }),
  ]);
  await deleteEvent(reopened, f.event_id, 'THIS', occurrence.id);
  expect(await listOccurrencesInMonth(reopened, 2028, 2)).toEqual([]);
  expect((await getTrialUsage()).event).toBe(1);
}, 60000);

test('reminders charge on first OS acceptance, recover a pending result and cancel when the event moves', async () => {
  const profile = await openGuestProfile();
  const f = event12Fixture;
  const db = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  seedEventRecipients(db);
  db.close();
  const now = new Date('2026-12-01T00:00:00.000Z');
  await createEvent(profile, eventDraft, 'event15', '2026-12-01');
  const os = new Map<string, string>();
  let isUncertain = false;
  const scheduler: ReminderScheduler = {
    async ensureScheduled(identifier, request) {
      const fireAt = (request as { fireAt: string }).fireAt;
      const hasSchedule = os.has(identifier);
      os.set(identifier, fireAt);
      if (isUncertain && !hasSchedule) throw new Error('OS accepted; response lost');
      return true;
    },
    async cancelScheduled(identifier) {
      os.delete(identifier);
      return true;
    },
  };
  const rule = { daysBefore: 7 as const, reminderTime: '08:00', isEnabled: true };
  await saveReminderRules(profile, f.event_id, [{ ...rule, isEnabled: false }], { now, scheduler });
  expect((await getTrialUsage()).reminder).toBe(0);
  expect(os.size).toBe(0);
  isUncertain = true;
  await expect(saveReminderRules(profile, f.event_id, [rule], { now, scheduler })).rejects.toThrow(
    'response lost',
  );
  expect((await getTrialUsage()).reminder).toBe(0);
  expect(os.size).toBe(1);
  isUncertain = false;
  const changedRule = { ...rule, reminderTime: '09:00' };
  await expect(
    saveReminderRules(profile, f.event_id, [changedRule], { now, scheduler }),
  ).resolves.toEqual({ outcome: 'saved' });
  expect((await getTrialUsage()).reminder).toBe(1);
  expect([...os.values()]).toEqual(['2026-12-13T02:00:00.000Z']);

  await updateEvent(profile, f.event_id, { ...eventDraft, day: 27 }, '2026-12-01');
  await refreshEventReminders(profile, f.event_id, { now, scheduler });
  expect([...os.values()]).toEqual(['2026-12-20T02:00:00.000Z']);
  expect((await getTrialUsage()).reminder).toBe(1);

  // Xong hết việc chuẩn bị của lần diễn ra thì hủy nhắc; bỏ đánh dấu thì đặt lại, không tính thêm lượt.
  const tasks = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  tasks.exec(`INSERT INTO occurrence_tasks(occurrence_id,title,completed_at)
    SELECT local_id,'Mua quà','2026-12-01T00:00:00.000Z' FROM event_occurrences
    WHERE event_id='${f.event_id}' AND local_date='2026-12-27' AND deleted_at IS NULL`);
  tasks.close();
  await refreshEventReminders(profile, f.event_id, { now, scheduler });
  expect(os.size).toBe(0);
  const reopen = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  reopen.exec("UPDATE occurrence_tasks SET completed_at = NULL WHERE title = 'Mua quà'");
  reopen.close();
  await refreshEventReminders(profile, f.event_id, { now, scheduler });
  expect([...os.values()]).toEqual(['2026-12-20T02:00:00.000Z']);
  expect((await getTrialUsage()).reminder).toBe(1);

  await deleteEvent(profile, f.event_id, 'THIS', f.occurrence_id);
  await refreshEventReminders(profile, f.event_id, { now, scheduler });
  expect(os.size).toBe(0);
  expect((await getTrialUsage()).reminder).toBe(1);
}, 60000);

test('reopening after the OS accepts a snooze recovers one alarm without charging another slot', async () => {
  const profile = await openGuestProfile();
  const f = event12Fixture;
  const db = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  seedEventRecipients(db);
  db.close();
  await createEvent(profile, eventDraft, 'snooze-event', '2026-12-01');
  const os = new Map<string, string>();
  let isInterrupted = false;
  const scheduler: ReminderScheduler = {
    async ensureScheduled(identifier, request) {
      os.set(identifier, (request as { fireAt: string }).fireAt);
      if (isInterrupted) throw new Error('OS accepted; app interrupted');
      return true;
    },
    async restoreScheduled(identifier, request) {
      os.set(identifier, (request as { fireAt: string }).fireAt);
    },
    async cancelScheduled(identifier) {
      os.delete(identifier);
      return true;
    },
  };
  const now = new Date('2026-12-20T16:50:00Z');
  const rule = { daysBefore: 0 as const, reminderTime: '23:55', isEnabled: true };
  await saveReminderRules(profile, f.event_id, [rule], { now, scheduler });
  const [oldId] = os.keys();

  isInterrupted = true;
  await expect(snoozeNextReminder(profile, f.event_id, 'hour', { now, scheduler })).rejects.toThrow(
    'app interrupted',
  );
  const newId = [...os.keys()].find((id) => id !== oldId);
  expect(newId).toBeDefined();
  expect(os.has(oldId)).toBe(false);
  expect(os.size).toBe(1);

  isInterrupted = false;
  const reopened = await openGuestProfile();
  const recovery = { now: new Date('2026-12-20T17:10:00Z'), scheduler };
  await refreshProfileReminders(reopened, recovery);
  expect([...os]).toEqual([[newId, '2026-12-20T17:50:00.000Z']]);

  // Android clears AlarmManager on force-stop while SQLite retains the confirmed snooze.
  os.clear();
  await refreshProfileReminders(reopened, recovery);
  await refreshProfileReminders(reopened, recovery);
  expect([...os]).toEqual([[newId, '2026-12-20T17:50:00.000Z']]);
  expect((await getTrialUsage()).reminder).toBe(1);

  await saveReminderRules(reopened, f.event_id, [{ ...rule, isEnabled: false }], recovery);
  expect(os.size).toBe(0);
  expect((await getTrialUsage()).reminder).toBe(1);
}, 60000);

function addPortableData(profile: LocalProfile, recordName: string, notificationId: string) {
  const key = '9007199254740993';
  const db = new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
  try {
    db.exec(`PRAGMA foreign_keys=ON; BEGIN;
      INSERT INTO recipients(local_id,name,relationship) VALUES (${key},'${recordName}','FRIEND');
      INSERT INTO recipient_preferences(local_id,recipient_id,category,value,polarity)
        VALUES (${key},${key},'Sở thích','Đọc sách','LIKE');
      INSERT INTO events(local_id,anchor_recipient_id,title,event_type,original_day,original_month)
        VALUES (${key},${key},'Sinh nhật','BIRTHDAY',20,12);
      INSERT INTO event_recipients(event_id,recipient_id) VALUES (${key},${key});
      INSERT INTO event_occurrences(local_id,event_id,anchor_recipient_id,local_date)
        VALUES (${key},${key},${key},'2026-12-20');
      INSERT INTO occurrence_recipients(occurrence_id,recipient_id) VALUES (${key},${key});
      INSERT INTO reminder_rules(local_id,event_id,days_before) VALUES (${key},${key},1);
      INSERT INTO notification_schedules(occurrence_id,days_before,event_id,scheduled_at,local_notification_id,status)
        VALUES (${key},1,${key},'2026-12-19T09:00:00Z','${notificationId}','SCHEDULED');
      INSERT INTO gifts(local_id,recipient_id,occurrence_id,suggestion_server_id,name)
        VALUES (${key},${key},${key},'${key}','Sách');
      INSERT INTO budgets(local_id,scope_type,occurrence_id,amount_x100)
        VALUES (${key},'EVENT',${key},${key});
      INSERT INTO expenses(local_id,gift_id,occurrence_id,expense_type,amount_x100,occurred_at)
        VALUES (${key},${key},${key},'GIFT',${key},'2026-12-19');
      INSERT INTO occurrence_tasks(local_id,occurrence_id,gift_id,title)
        VALUES (${key},${key},${key},'Gói quà');
      INSERT INTO draft_preferences(id,recipient_id,category,value,polarity)
        VALUES (${key},${key},'Hobby','Đọc sách','LIKE');
      INSERT INTO app_settings_local(key,value) VALUES ('refreshToken','sensitive-value');
      COMMIT;`);
  } finally {
    db.close();
  }
}

test('account export scopes settings and data to one owner and preserves 64-bit keys', async () => {
  const accountA = await linkGuestProfile('9007199254740993');
  const accountB = await linkGuestProfile('9007199254740995');
  addPortableData(accountA, 'Account A', 'private-os-id-a');
  addPortableData(accountB, 'Account B', 'private-os-id-b');
  await saveLocalAccountSettings(accountA, {
    timezone: 'Asia/Tokyo',
    language: 'ja',
    currency: 'JPY',
    notificationPrivacy: false,
  });
  expect((await readLocalAccountSettings(accountA)).timezone).toBe('Asia/Tokyo');
  expect((await readLocalAccountSettings(accountA)).notificationPrivacy).toBe(false);

  expect((await readLocalAccountSettings(accountB)).timezone).toBe('Asia/Ho_Chi_Minh');
  expect((await readLocalAccountSettings(accountB)).notificationPrivacy).toBe(true);

  expect((await readLocalAccountSettings(accountA)).timezone).toBe('Asia/Tokyo');

  const exportedA = await exportLocalProfile(accountA);
  expect(exportedA.settings).toEqual({
    timezone: 'Asia/Tokyo',
    language: 'ja',
    currency: 'JPY',
    notificationPrivacy: false,
    remindersEnabled: true,
    reminderTime: '08:00',
  });
  const exactId = '9007199254740993';
  for (const rows of Object.values(JSON.parse(JSON.stringify(exportedA.data))) as Record<
    string,
    unknown
  >[][]) {
    expect(rows).toHaveLength(1);
    const identifiers = Object.entries(rows[0]).filter(
      ([key]) => key === 'id' || key.endsWith('_id'),
    );
    expect(identifiers.length).toBeGreaterThan(0);
    for (const [, value] of identifiers) {
      if (value !== null) expect(value).toBe(exactId);
    }
  }
  expect(exportedA.data.expenses[0]?.amount_x100).toBe(exactId);
  expect(exportedA.data.recipients[0]?.name).toBe('Account A');
  expect(JSON.stringify(exportedA)).not.toMatch(
    /Account B|refreshToken|sensitive-value|private-os-id/,
  );
  expect((await exportLocalProfile(accountB)).data.recipients[0]?.name).toBe('Account B');
  expect((await readLocalAccountSettings(accountB)).notificationPrivacy).toBe(true);
  await expect(
    exportLocalProfile({ ...accountA, serverUserId: accountB.serverUserId }),
  ).rejects.toThrow('Profile is no longer active');
});

test('deletion checks the SQLite owner even when File.exists is false', async () => {
  const account = await linkGuestProfile('101');
  const other = await linkGuestProfile('202');
  const path = mockJoin(mockDirectory, account.dbName);
  copyFileSync(mockJoin(mockDirectory, other.dbName), path);
  const cancelScheduled = jest.fn(async () => true);
  await expect(deleteLocalAccountProfile('101', { cancelScheduled })).rejects.toThrow(
    'Profile owner does not match registry',
  );
  expect(cancelScheduled).not.toHaveBeenCalled();
  expect(mockExistsSync(path)).toBe(true);
});

test('deletion completes if the profile database was already missing before planning', async () => {
  const account = await linkGuestProfile('103');
  const path = mockJoin(mockDirectory, account.dbName);
  mockRmSync(path);
  await deleteLocalAccountProfile('103', { cancelScheduled: async () => true });
  expect(mockExistsSync(path)).toBe(false);
  await expect(openAccountProfile('103')).rejects.toThrow('Account profile not found');
});

test('confirmed deletion retries only owner files and schedules and keeps installation quotas', async () => {
  const guestA = await openGuestProfile();
  const trialCreate = (profile: LocalProfile, operationId: string) =>
    guardedCreate({
      profile,
      kind: 'recipient',
      operationId,
      statements: [recipient('1')],
    });
  await trialCreate(guestA, 'guest-a');
  const ownerA = '9007199254740993';
  const accountA = await linkGuestProfile(ownerA, guestA);
  const ownerB = '9007199254740995';
  const accountB = await linkGuestProfile(ownerB);
  addPortableData(accountA, 'Account A', 'known-a');
  addPortableData(accountB, 'Account B', 'known-b');

  const backup = await openGuestProfile();
  await trialCreate(backup, 'guest-import-a');
  await saveLocalAccountSettings(accountA, { notificationPrivacy: false });
  await saveLocalAccountSettings(backup, { notificationPrivacy: true });
  expect(await linkGuestProfile(ownerA, backup)).toEqual(accountA);
  expect((await readLocalAccountSettings(accountA)).notificationPrivacy).toBe(false);
  const guest = await openGuestProfile();
  await expect(
    scheduleReminder(
      {
        profile: accountA,
        operationId: 'pending-a',
        request: null,
        statements: [{ sql: 'INSERT INTO profile.reminder_rules(event_id) VALUES(1)' }],
      },
      {
        ensureScheduled: async () => {
          throw new Error('unknown OS outcome');
        },
        cancelScheduled: async () => false,
      },
    ),
  ).rejects.toThrow('unknown OS outcome');

  const activeSchedules = new Set(['known-a', 'pending-a', 'orphan-a', 'known-b']);
  const cancelScheduled = jest.fn(async (id: string) => {
    activeSchedules.delete(id);
    return id !== 'known-a';
  });
  const scheduler = {
    cancelScheduled,
    listProfileSchedules: jest.fn(async () =>
      activeSchedules.has('orphan-a') ? ['orphan-a'] : [],
    ),
  };
  await expect(deleteLocalAccountProfile(ownerA, scheduler)).rejects.toThrow(
    'Reminder cancellation is pending',
  );
  expect(mockExistsSync(mockJoin(mockDirectory, accountA.dbName))).toBe(true);
  await expect(openAccountProfile(ownerA)).rejects.toThrow('deletion is in progress');
  cancelScheduled.mockImplementation(async (id) => {
    activeSchedules.delete(id);
    return true;
  });
  mockFailDeletion = backup.dbName;
  await expect(deleteLocalAccountProfile(ownerA, scheduler)).rejects.toThrow(
    'injected file deletion failure',
  );
  expect(mockExistsSync(mockJoin(mockDirectory, accountA.dbName))).toBe(false);
  expect(mockExistsSync(mockJoin(mockDirectory, backup.dbName))).toBe(true);
  expect(scheduler.listProfileSchedules).toHaveBeenCalledWith([accountA.dbName, backup.dbName]);

  mockFailDeletion = undefined;
  await expect(deleteLocalAccountProfile(ownerA, scheduler)).resolves.toBeUndefined();
  await expect(deleteLocalAccountProfile(ownerA, scheduler)).resolves.toBeUndefined();
  await expect(openAccountProfile(ownerA)).rejects.toThrow('Account profile not found');
  await expect(queryFirst(accountA, 'SELECT 1')).rejects.toThrow('deletion is in progress');
  expect(mockExistsSync(mockJoin(mockDirectory, accountA.dbName))).toBe(false);
  expect(mockExistsSync(mockJoin(mockDirectory, backup.dbName))).toBe(false);
  expect(await openAccountProfile(ownerB)).toEqual(accountB);
  expect((await exportLocalProfile(accountB)).data.recipients[0]?.name).toBe('Account B');
  expect(await openGuestProfile()).toEqual(guest);
  expect(activeSchedules).toEqual(new Set(['known-b']));
  expect(cancelScheduled).not.toHaveBeenCalledWith('known-b');
  expect((await getTrialUsage()).recipient).toBe(2);
  expect(await trialCreate(guest, 'outside-quota')).toBe('limit-reached');
  const registryDb = new MockDatabaseSync(mockJoin(mockDirectory, 'giftmate-installation.db'));
  try {
    expect(registryDb.prepare('SELECT owner FROM profiles ORDER BY id').all()).toEqual([
      { owner: ownerB },
      { owner: null },
    ]);
    expect(registryDb.prepare('SELECT operation_id FROM operations').all()).toEqual([]);
    expect(registryDb.prepare('SELECT count(*) AS remaining FROM profile_deletions').get()).toEqual(
      { remaining: 0 },
    );
  } finally {
    registryDb.close();
  }
});
