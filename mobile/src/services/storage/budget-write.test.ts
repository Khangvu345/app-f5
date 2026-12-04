/** @jest-environment node */
// Kiểm thử saveBudget trên SQLite thật: tạo mới, cập nhật, dữ liệu sai,
// khách bị chặn và cách ly hồ sơ A/B. Dùng đúng giao diện FE sẽ sử dụng
// (LocalProfile do openGuestProfile / linkGuestProfile mở).
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as mockJoin } from 'node:path';
import { DatabaseSync as MockDatabaseSync } from 'node:sqlite';
import { Worker as MockWorker } from 'node:worker_threads';

import { BudgetError, type BudgetErrorCode, type BudgetScope } from '@/types/budget';
import type { LocalProfile } from '@/types/local-storage';

import { setBudgetTestProfile } from './__fixtures__/budget-auth';
import { saveBudget } from './budget-write';
import { linkGuestProfile, openAccountProfile, openGuestProfile } from './local-storage';

jest.mock('@/store/auth.store', () => jest.requireActual('./__fixtures__/budget-auth'));

jest.setTimeout(30000);

const mockDirectory = mkdtempSync(mockJoin(tmpdir(), 'giftmate-budget-write-'));

jest.mock('expo-sqlite', () => ({
  get defaultDatabaseDirectory() {
    return mockDirectory;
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
          if (action === 'run') { const r = db.prepare(sql).run(...params); value = { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) }; }
          if (action === 'first') value = db.prepare(sql).get(...params) ?? null;
          if (action === 'all') value = db.prepare(sql).all(...params);
          if (action === 'close') db.close();
          parentPort.postMessage({ id, value });
        } catch (error) { parentPort.postMessage({ id, error: String(error) }); }
      });
    `,
      { eval: true, workerData: mockJoin(mockDirectory, name) },
    );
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
        const id = next++;
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, action, sql, params });
      });
    return {
      execAsync: (sql: string) => call('exec', sql),
      runAsync: (sql: string, ...params: (string | number | null)[]) => call('run', sql, params),
      getFirstAsync: (sql: string, ...params: (string | number | null)[]) =>
        call('first', sql, params),
      getAllAsync: (sql: string, ...params: (string | number | null)[]) => call('all', sql, params),
      closeAsync: async () => {
        await call('close');
        await worker.terminate();
      },
    };
  },
}));

beforeEach(() => {
  setBudgetTestProfile(null);
  for (const file of readdirSync(mockDirectory)) {
    rmSync(mockJoin(mockDirectory, file), { force: true });
  }
});

afterAll(() => rmSync(mockDirectory, { recursive: true, force: true }));

const annual = (scopeYear: number): BudgetScope => ({ type: 'ANNUAL', scopeYear });
const event = (occurrenceId: string): BudgetScope => ({ type: 'EVENT', occurrenceId });

// ID lần diễn ra mẫu, lớn hơn 2^53 - 1 để kiểm tra giữ đủ 64 bit.
const OCCURRENCE_ID = '9007199254740993';
const OTHER_OCCURRENCE_ID = '9007199254740994';

interface BudgetRow {
  local_id: string;
  amount_x100: string;
  currency: string;
  alert_threshold_percent: number;
  deleted_at: string | null;
  local_rev: number;
}

// Mở một hồ sơ tài khoản mới tinh.
async function openAccount(serverUserId: string): Promise<LocalProfile> {
  const guest = await openGuestProfile();
  const profile = await linkGuestProfile(serverUserId, guest);
  setBudgetTestProfile(profile);
  return profile;
}

function openDb(profile: LocalProfile): MockDatabaseSync {
  return new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
}

// Seed một người nhận, một sự kiện và một lần diễn ra vào file hồ sơ.
// Đứng thay cho #12 vì #12 chưa ghép.
function seedOccurrence(db: MockDatabaseSync, occurrenceId: string): void {
  db.exec(`PRAGMA foreign_keys = ON; BEGIN;
    INSERT INTO recipients(local_id, name, relationship, birth_day, birth_month, birth_year) VALUES(1, 'Linh', 'FRIEND', 20, 12, 2000);
    INSERT INTO events(local_id, anchor_recipient_id, title, event_type, original_day, original_month)
      VALUES(9007199254740992, 1, 'Sinh nhật Linh', 'BIRTHDAY', 20, 12);
    INSERT INTO event_recipients(event_id, recipient_id) VALUES(9007199254740992, 1);
    INSERT INTO event_occurrences(local_id, event_id, anchor_recipient_id, local_date)
      VALUES(${occurrenceId}, 9007199254740992, 1, '2026-12-20');
    INSERT INTO occurrence_recipients(occurrence_id, recipient_id) VALUES(${occurrenceId}, 1);
    COMMIT;`);
}

function readBudget(db: MockDatabaseSync, scope: BudgetScope): BudgetRow | undefined {
  const sql =
    scope.type === 'ANNUAL'
      ? `SELECT CAST(local_id AS TEXT) AS local_id, CAST(amount_x100 AS TEXT) AS amount_x100,
          currency, alert_threshold_percent, deleted_at, local_rev
         FROM budgets WHERE scope_type = 'ANNUAL' AND scope_year = ?`
      : `SELECT CAST(local_id AS TEXT) AS local_id, CAST(amount_x100 AS TEXT) AS amount_x100,
          currency, alert_threshold_percent, deleted_at, local_rev
         FROM budgets WHERE scope_type = 'EVENT' AND occurrence_id = ?`;
  const key = scope.type === 'ANNUAL' ? scope.scopeYear : scope.occurrenceId;
  return db.prepare(sql).get(key) as BudgetRow | undefined;
}

function countBudgets(db: MockDatabaseSync): number {
  const row = db.prepare('SELECT count(*) AS count FROM budgets').get() as { count: number };
  return row.count;
}

async function expectBudgetError(promise: Promise<unknown>, code: BudgetErrorCode): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(BudgetError);
    expect((error as BudgetError).code).toBe(code);
    return;
  }
  throw new Error(`mong lỗi ${code} nhưng lưu thành công`);
}

test('tạo mới ngân sách năm: ngưỡng mặc định 80, đọc lại đúng chuỗi thập phân', async () => {
  const profile = await openAccount('1001');
  const created = await saveBudget({
    profile,
    scope: annual(2026),
    amountX100: '50000000',
    currency: 'VND',
  });
  expect(created.alertThresholdPercent).toBe(80);
  expect(created.amountX100).toBe('50000000');
  expect(created.currency).toBe('VND');
  expect(created.scope).toEqual(annual(2026));
  const db = openDb(profile);
  expect(countBudgets(db)).toBe(1);
  const row = readBudget(db, annual(2026));
  expect(row?.local_id).toBe(created.budgetId);
  expect(row?.amount_x100).toBe('50000000');
  expect(row?.currency).toBe('VND');
  expect(row?.alert_threshold_percent).toBe(80);
  expect(row?.deleted_at).toBeNull();
  expect(row?.local_rev).toBe(1);
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  db.close();
});

test('cập nhật cùng năm: một bản ghi, giữ ngưỡng khi sửa tiền, đổi tiền vẫn một bản ghi', async () => {
  const profile = await openAccount('1001');
  const created = await saveBudget({
    profile,
    scope: annual(2026),
    amountX100: '50000000',
    currency: 'VND',
    alertThresholdPercent: 90,
  });
  // Sửa số tiền mà không đổi ngưỡng thì giữ ngưỡng 90 đã đặt.
  const updated = await saveBudget({
    profile,
    scope: annual(2026),
    amountX100: '60000000',
    currency: 'VND',
  });
  expect(updated.budgetId).toBe(created.budgetId);
  expect(updated.amountX100).toBe('60000000');
  expect(updated.alertThresholdPercent).toBe(90);
  // Đổi đồng tiền vẫn cập nhật đúng một bản ghi của phạm vi, không thêm mới.
  const changedCurrency = await saveBudget({
    profile,
    scope: annual(2026),
    amountX100: '60000000',
    currency: 'USD',
  });
  expect(changedCurrency.budgetId).toBe(created.budgetId);
  expect(changedCurrency.currency).toBe('USD');
  expect(changedCurrency.alertThresholdPercent).toBe(90);
  const db = openDb(profile);
  expect(countBudgets(db)).toBe(1);
  const row = readBudget(db, annual(2026));
  expect(row?.local_id).toBe(created.budgetId);
  expect(row?.amount_x100).toBe('60000000');
  expect(row?.currency).toBe('USD');
  expect(row?.alert_threshold_percent).toBe(90);
  db.close();
});

test('dữ liệu sai: từ chối và giữ nguyên ngân sách cũ', async () => {
  const profile = await openAccount('1001');
  await saveBudget({
    profile,
    scope: annual(2026),
    amountX100: '50000000',
    currency: 'VND',
    alertThresholdPercent: 80,
  });
  const badAmounts = ['0', '-5', '10.5', 'abc', '', ' 50000000', '1000000000000000000'];
  for (const amountX100 of badAmounts) {
    await expectBudgetError(
      saveBudget({ profile, scope: annual(2026), amountX100, currency: 'VND' }),
      'INVALID_AMOUNT',
    );
  }
  for (const currency of ['vnd', 'VN', 'VNDD', 'V1D', '']) {
    await expectBudgetError(
      saveBudget({ profile, scope: annual(2026), amountX100: '50000000', currency }),
      'INVALID_CURRENCY',
    );
  }
  for (const alertThresholdPercent of [0, 101, 80.5, Number.NaN]) {
    await expectBudgetError(
      saveBudget({
        profile,
        scope: annual(2026),
        amountX100: '50000000',
        currency: 'VND',
        alertThresholdPercent,
      }),
      'INVALID_THRESHOLD',
    );
  }
  // Năm ngoài giới hạn schema bị từ chối và cũng không chạm vào ngân sách cũ.
  await expect(
    saveBudget({ profile, scope: annual(0), amountX100: '1', currency: 'VND' }),
  ).rejects.toThrow('Năm ngân sách');
  const db = openDb(profile);
  expect(countBudgets(db)).toBe(1);
  const row = readBudget(db, annual(2026));
  expect(row?.amount_x100).toBe('50000000');
  expect(row?.currency).toBe('VND');
  expect(row?.alert_threshold_percent).toBe(80);
  expect(row?.local_rev).toBe(1);
  db.close();
});

test('khách bị chặn: LOGIN_REQUIRED, không ghi gì', async () => {
  const guest = await openGuestProfile();
  await expectBudgetError(
    saveBudget({ profile: guest, scope: annual(2026), amountX100: '50000000', currency: 'VND' }),
    'LOGIN_REQUIRED',
  );
  const db = openDb(guest);
  expect(countBudgets(db)).toBe(0);
  db.close();
});

test('cách ly hồ sơ A/B và mở lại tài khoản vẫn cập nhật đúng bản ghi', async () => {
  const accountA = await openAccount('1001');
  const accountB = await openAccount('1002');
  expect(accountA.dbName).not.toBe(accountB.dbName);
  setBudgetTestProfile(accountA);
  const savedA = await saveBudget({
    profile: accountA,
    scope: annual(2026),
    amountX100: '50000000',
    currency: 'VND',
  });
  setBudgetTestProfile(accountB);
  const savedB = await saveBudget({
    profile: accountB,
    scope: annual(2026),
    amountX100: '70000000',
    currency: 'VND',
  });
  expect(savedB.amountX100).toBe('70000000');
  expect(savedB.currency).toBe('VND');
  // local_id là AUTOINCREMENT theo từng file hồ sơ nên hai hồ sơ có thể trùng
  // budgetId; cách ly chứng minh bằng số tiền trong từng file, không phải bằng ID.
  const dbA = openDb(accountA);
  const dbB = openDb(accountB);
  expect(countBudgets(dbA)).toBe(1);
  expect(countBudgets(dbB)).toBe(1);
  expect(readBudget(dbA, annual(2026))?.amount_x100).toBe('50000000');
  expect(readBudget(dbB, annual(2026))?.amount_x100).toBe('70000000');
  dbA.close();
  dbB.close();
  // Đóng và mở lại file tài khoản A rồi lưu tiếp: vẫn đúng bản ghi của A.
  const reopenedA = await openAccountProfile('1001');
  expect(reopenedA.dbName).toBe(accountA.dbName);
  setBudgetTestProfile(reopenedA);
  const updatedA = await saveBudget({
    profile: reopenedA,
    scope: annual(2026),
    amountX100: '55000000',
    currency: 'VND',
  });
  expect(updatedA.budgetId).toBe(savedA.budgetId);
  const dbA2 = openDb(accountA);
  expect(countBudgets(dbA2)).toBe(1);
  expect(readBudget(dbA2, annual(2026))?.amount_x100).toBe('55000000');
  const dbB2 = openDb(accountB);
  expect(readBudget(dbB2, annual(2026))?.amount_x100).toBe('70000000');
  dbA2.close();
  dbB2.close();
});

test('ngân sách dịp: dịp tồn tại thì lưu, dịp lạ hoặc dịp của hồ sơ khác thì chặn', async () => {
  const accountA = await openAccount('1001');
  const dbA = openDb(accountA);
  seedOccurrence(dbA, OCCURRENCE_ID);
  dbA.close();
  const created = await saveBudget({
    profile: accountA,
    scope: event(OCCURRENCE_ID),
    amountX100: '50000000',
    currency: 'VND',
  });
  expect(created.scope).toEqual(event(OCCURRENCE_ID));
  // Lưu lại cùng dịp: cập nhật đúng một bản ghi.
  const updated = await saveBudget({
    profile: accountA,
    scope: event(OCCURRENCE_ID),
    amountX100: '60000000',
    currency: 'VND',
  });
  expect(updated.budgetId).toBe(created.budgetId);
  const dbA2 = openDb(accountA);
  expect(countBudgets(dbA2)).toBe(1);
  expect(readBudget(dbA2, event(OCCURRENCE_ID))?.amount_x100).toBe('60000000');
  expect(readBudget(dbA2, event(OCCURRENCE_ID))?.local_id).toBe(created.budgetId);
  expect(dbA2.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  dbA2.close();
  // Dịp không tồn tại trong hồ sơ A.
  await expectBudgetError(
    saveBudget({
      profile: accountA,
      scope: event(OTHER_OCCURRENCE_ID),
      amountX100: '50000000',
      currency: 'VND',
    }),
    'OCCURRENCE_NOT_FOUND',
  );
  // Dịp chỉ tồn tại trong hồ sơ B thì hồ sơ A vẫn không thấy.
  const accountB = await openAccount('1002');
  const dbB = openDb(accountB);
  seedOccurrence(dbB, OTHER_OCCURRENCE_ID);
  dbB.close();
  setBudgetTestProfile(accountA);
  await expectBudgetError(
    saveBudget({
      profile: accountA,
      scope: event(OTHER_OCCURRENCE_ID),
      amountX100: '50000000',
      currency: 'VND',
    }),
    'OCCURRENCE_NOT_FOUND',
  );
  setBudgetTestProfile(accountB);
  const savedB = await saveBudget({
    profile: accountB,
    scope: event(OTHER_OCCURRENCE_ID),
    amountX100: '50000000',
    currency: 'VND',
  });
  expect(savedB.scope).toEqual(event(OTHER_OCCURRENCE_ID));
  const dbA3 = openDb(accountA);
  expect(countBudgets(dbA3)).toBe(1);
  dbA3.close();
});

test('khôi phục ngân sách đã xóa mềm: đúng một bản ghi, cùng local_id', async () => {
  const profile = await openAccount('1001');
  const created = await saveBudget({
    profile,
    scope: annual(2026),
    amountX100: '50000000',
    currency: 'VND',
    alertThresholdPercent: 80,
  });
  const db = openDb(profile);
  db.exec(
    `UPDATE budgets SET deleted_at = '2026-11-27T00:00:00Z' WHERE local_id = ${created.budgetId}`,
  );
  expect(readBudget(db, annual(2026))?.deleted_at).not.toBeNull();
  db.close();
  const restored = await saveBudget({
    profile,
    scope: annual(2026),
    amountX100: '70000000',
    currency: 'VND',
    alertThresholdPercent: 90,
  });
  expect(restored.budgetId).toBe(created.budgetId);
  expect(restored.amountX100).toBe('70000000');
  expect(restored.alertThresholdPercent).toBe(90);
  const db2 = openDb(profile);
  expect(countBudgets(db2)).toBe(1);
  const row = readBudget(db2, annual(2026));
  expect(row?.local_id).toBe(created.budgetId);
  expect(row?.deleted_at).toBeNull();
  db2.close();
});

test('PROFILE_MISMATCH khi hồ sơ không thuộc tài khoản đang mở', async () => {
  const accountA = await openAccount('1001');
  await openAccount('1002');
  // Đối tượng hồ sơ ghép file của A với tài khoản của B.
  const forged: LocalProfile = { dbName: accountA.dbName, serverUserId: '1002' };
  await expectBudgetError(
    saveBudget({ profile: forged, scope: annual(2026), amountX100: '50000000', currency: 'VND' }),
    'PROFILE_MISMATCH',
  );
  // Tên file không theo quy ước của #10.
  await expectBudgetError(
    saveBudget({
      profile: { dbName: 'giftmate-profile-999.db', serverUserId: '1001' },
      scope: annual(2026),
      amountX100: '50000000',
      currency: 'VND',
    }),
    'PROFILE_MISMATCH',
  );
  const db = openDb(accountA);
  expect(countBudgets(db)).toBe(0);
  db.close();
});

test('hai lần lưu đồng thời cùng phạm vi chỉ tạo một bản ghi', async () => {
  const profile = await openAccount('1001');
  const results = await Promise.all([
    saveBudget({ profile, scope: annual(2026), amountX100: '50000000', currency: 'VND' }),
    saveBudget({ profile, scope: annual(2026), amountX100: '60000000', currency: 'VND' }),
  ]);
  expect(results[0].budgetId).toBe(results[1].budgetId);
  const db = openDb(profile);
  expect(countBudgets(db)).toBe(1);
  expect(['50000000', '60000000']).toContain(readBudget(db, annual(2026))?.amount_x100);
  db.close();
});
