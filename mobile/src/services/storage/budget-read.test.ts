/** @jest-environment node */
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as mockJoin } from 'node:path';
import { DatabaseSync as MockDatabaseSync } from 'node:sqlite';
import { Worker as MockWorker } from 'node:worker_threads';

import { getStatistics } from '@/features/statistics/api/statistics.api';
import { BudgetError } from '@/types/budget';

import { setBudgetTestProfile } from './__fixtures__/budget-auth';
import { getBudgetSummary } from './budget-read';
import { linkGuestProfile, openGuestProfile } from './local-storage';

jest.mock('@/store/auth.store', () => jest.requireActual('./__fixtures__/budget-auth'));

jest.setTimeout(30000);

// Jest cho phép biến có tiền tố mock trong module factory được hoisting.
const mockDirectory = mkdtempSync(mockJoin(tmpdir(), 'giftmate-budget-read-'));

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

      parentPort.on('message', ({ id, action, sql, params = [] }) => {
        try {
          let value;
          const bindings =
            params.length === 1 && Array.isArray(params[0]) ? params[0] : params;

          if (action === 'exec') {
            db.exec(sql);
          }

          if (action === 'run') {
            const result = db.prepare(sql).run(...bindings);
            value = {
              lastInsertRowId: Number(result.lastInsertRowid),
              changes: Number(result.changes),
            };
          }

          if (action === 'first') {
            value = db.prepare(sql).get(...bindings) ?? null;
          }

          if (action === 'all') {
            value = db.prepare(sql).all(...bindings);
          }

          if (action === 'close') {
            db.close();
          }

          parentPort.postMessage({ id, value });
        } catch (error) {
          parentPort.postMessage({ id, error: String(error) });
        }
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

// Ghi thẳng vào file hồ sơ qua node:sqlite để dựng fixture, không qua
// saveBudget (thuộc Agent 1). Sự kiện và lần diễn ra phải ghi trong cùng
// một giao dịch vì khóa ngoại của chúng là DEFERRABLE INITIALLY DEFERRED.
function seedSql(dbName: string, sql: string): void {
  const db = new MockDatabaseSync(mockJoin(mockDirectory, dbName));
  try {
    db.exec(`PRAGMA foreign_keys=ON; BEGIN; ${sql} COMMIT;`);
  } finally {
    db.close();
  }
}

function seedOccurrence(dbName: string, occurrenceId: string, localDate: string): void {
  seedSql(
    dbName,
    `INSERT INTO recipients(local_id,name,relationship) VALUES(1,'Linh','FRIEND');
    INSERT INTO events(local_id,anchor_recipient_id,title,event_type,original_day,original_month)
      VALUES(2,1,'Sinh nhật','BIRTHDAY',20,12);
    INSERT INTO event_recipients(event_id,recipient_id) VALUES(2,1);
    INSERT INTO event_occurrences(local_id,event_id,anchor_recipient_id,local_date)
      VALUES('${occurrenceId}',2,1,'${localDate}');
    INSERT INTO occurrence_recipients(occurrence_id,recipient_id) VALUES('${occurrenceId}',1);`,
  );
}

function seedExpense(
  dbName: string,
  localId: number,
  occurrenceId: string | null,
  amountX100: number,
  currency: string,
  occurredAt: string,
  counted = 1,
): void {
  seedSql(
    dbName,
    `INSERT INTO expenses(local_id,occurrence_id,expense_type,amount_x100,currency,occurred_at,is_counted_in_actual_spend)
      VALUES(${localId},${occurrenceId === null ? 'NULL' : `'${occurrenceId}'`},'GIFT',${amountX100},'${currency}','${occurredAt}',${counted});`,
  );
}

async function expectBudgetError(promise: Promise<unknown>, code: string): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(BudgetError);
    expect((error as BudgetError).code).toBe(code);
    return;
  }
  throw new Error(`đáng lẽ phải lỗi ${code}`);
}

test('ngân sách năm chưa có chi thì tổng 0, phần trăm 0, chưa cảnh báo', async () => {
  const guest = await openGuestProfile();
  const account = await linkGuestProfile('9007199254740993', guest);
  setBudgetTestProfile(account);
  seedSql(
    account.dbName,
    `INSERT INTO budgets(scope_type,scope_year,amount_x100,currency,alert_threshold_percent)
      VALUES('ANNUAL',2026,50000000,'VND',80);`,
  );
  const summary = await getBudgetSummary({
    profile: account,
    scope: { type: 'ANNUAL', scopeYear: 2026 },
    currency: 'VND',
  });
  expect(summary).toEqual({
    scope: { type: 'ANNUAL', scopeYear: 2026 },
    currency: 'VND',
    budgetAmountX100: '50000000',
    actualSpendX100: '0',
    alertThresholdPercent: 80,
    percent: 0,
    alert: false,
  });
});

test('ngưỡng 80%: 300.000 → 60%, 399.999 → 79.9%, 400.000 → 80% cảnh báo, 450.000 → 90%', async () => {
  const guest = await openGuestProfile();
  const account = await linkGuestProfile('9007199254740993', guest);
  setBudgetTestProfile(account);
  seedSql(
    account.dbName,
    `INSERT INTO budgets(scope_type,scope_year,amount_x100,currency,alert_threshold_percent)
      VALUES('ANNUAL',2026,50000000,'VND',80);`,
  );
  const scope = { type: 'ANNUAL', scopeYear: 2026 } as const;
  const read = () => getBudgetSummary({ profile: account, scope, currency: 'VND' });

  seedExpense(account.dbName, 20, null, 30000000, 'VND', '2026-12-12');
  expect(await read()).toMatchObject({
    actualSpendX100: '30000000',
    percent: 60,
    alert: false,
  });

  // Thêm 99.999 → tổng 399.999, vẫn dưới ngưỡng, hiển thị cắt bỏ còn 79.9%.
  seedExpense(account.dbName, 21, null, 9999900, 'VND', '2026-11-01');
  expect(await read()).toMatchObject({
    actualSpendX100: '39999900',
    percent: 79.9,
    alert: false,
  });

  // Thêm 1 đồng → đúng 400.000, bắt đầu cảnh báo.
  seedExpense(account.dbName, 22, null, 100, 'VND', '2026-11-02');
  expect(await read()).toMatchObject({
    actualSpendX100: '40000000',
    percent: 80,
    alert: true,
  });

  // Thêm 50.000 → 450.000, hiển thị 90% và cảnh báo.
  seedExpense(account.dbName, 23, null, 5000000, 'VND', '2026-11-03');
  expect(await read()).toMatchObject({
    actualSpendX100: '45000000',
    percent: 90,
    alert: true,
  });
});

test('có chi nhưng chưa đặt ngân sách thì vẫn trả tổng, các trường ngân sách null', async () => {
  const guest = await openGuestProfile();
  const account = await linkGuestProfile('9007199254740993', guest);
  setBudgetTestProfile(account);
  seedExpense(account.dbName, 20, null, 1234500, 'VND', '2026-05-01');
  const summary = await getBudgetSummary({
    profile: account,
    scope: { type: 'ANNUAL', scopeYear: 2026 },
    currency: 'VND',
  });
  expect(summary).toEqual({
    scope: { type: 'ANNUAL', scopeYear: 2026 },
    currency: 'VND',
    budgetAmountX100: null,
    actualSpendX100: '1234500',
    alertThresholdPercent: null,
    percent: null,
    alert: null,
  });
});

test('ngân sách VND, xem USD thì ngân sách null nhưng vẫn trả tổng USD riêng', async () => {
  const guest = await openGuestProfile();
  const account = await linkGuestProfile('9007199254740993', guest);
  setBudgetTestProfile(account);
  seedSql(
    account.dbName,
    `INSERT INTO budgets(scope_type,scope_year,amount_x100,currency,alert_threshold_percent)
      VALUES('ANNUAL',2026,50000000,'VND',80);`,
  );
  seedExpense(account.dbName, 20, null, 250000, 'USD', '2026-06-01');
  seedExpense(account.dbName, 21, null, 1000000, 'VND', '2026-06-01');
  const usd = await getBudgetSummary({
    profile: account,
    scope: { type: 'ANNUAL', scopeYear: 2026 },
    currency: 'USD',
  });
  expect(usd).toMatchObject({
    budgetAmountX100: null,
    actualSpendX100: '250000',
    alert: null,
  });
  // Hai đồng tiền không cộng lẫn: tổng VND chỉ có khoản VND.
  const vnd = await getBudgetSummary({
    profile: account,
    scope: { type: 'ANNUAL', scopeYear: 2026 },
    currency: 'VND',
  });
  expect(vnd).toMatchObject({ actualSpendX100: '1000000', percent: 2, alert: false });
});

test('khoản ngoài dịp tính vào năm nhưng không tính vào dịp', async () => {
  const occurrenceId = '9007199254740993';
  const guest = await openGuestProfile();
  const account = await linkGuestProfile('9007199254740993', guest);
  setBudgetTestProfile(account);
  seedOccurrence(account.dbName, occurrenceId, '2026-12-20');
  seedSql(
    account.dbName,
    `INSERT INTO budgets(scope_type,occurrence_id,amount_x100,currency,alert_threshold_percent)
      VALUES('EVENT','${occurrenceId}',60000000,'VND',80);
    INSERT INTO budgets(scope_type,scope_year,amount_x100,currency,alert_threshold_percent)
      VALUES('ANNUAL',2026,50000000,'VND',80);`,
  );
  seedExpense(account.dbName, 20, occurrenceId, 32000000, 'VND', '2026-12-12');
  seedExpense(account.dbName, 21, null, 9999900, 'VND', '2026-11-01');

  const occurrence = await getBudgetSummary({
    profile: account,
    scope: { type: 'EVENT', occurrenceId },
    currency: 'VND',
  });
  expect(occurrence).toMatchObject({
    budgetAmountX100: '60000000',
    actualSpendX100: '32000000',
    percent: 53.3,
    alert: false,
  });

  // Tổng năm nhận đủ cả hai khoản: 320.000 + 99.999 = 419.999, vượt ngưỡng 80%.
  const annual = await getBudgetSummary({
    profile: account,
    scope: { type: 'ANNUAL', scopeYear: 2026 },
    currency: 'VND',
  });
  expect(annual).toMatchObject({
    budgetAmountX100: '50000000',
    actualSpendX100: '41999900',
    percent: 83.9,
    alert: true,
  });
});

test('đọc lại sau khi sửa hoặc bỏ khoản chi thì tổng cập nhật theo', async () => {
  const guest = await openGuestProfile();
  const account = await linkGuestProfile('9007199254740993', guest);
  setBudgetTestProfile(account);
  seedSql(
    account.dbName,
    `INSERT INTO budgets(scope_type,scope_year,amount_x100,currency,alert_threshold_percent)
      VALUES('ANNUAL',2026,50000000,'VND',80);`,
  );
  const scope = { type: 'ANNUAL', scopeYear: 2026 } as const;
  const read = () => getBudgetSummary({ profile: account, scope, currency: 'VND' });

  seedExpense(account.dbName, 20, null, 30000000, 'VND', '2026-12-12');
  expect(await read()).toMatchObject({ actualSpendX100: '30000000', alert: false });

  // Sửa khoản chi lên 400.000 → cảnh báo bật.
  seedSql(account.dbName, `UPDATE expenses SET amount_x100=40000000 WHERE local_id=20;`);
  expect(await read()).toMatchObject({ actualSpendX100: '40000000', alert: true });

  // Khoản không tính vào thực chi thì view loại ra.
  seedExpense(account.dbName, 21, null, 5000000, 'VND', '2026-12-13', 0);
  expect(await read()).toMatchObject({ actualSpendX100: '40000000', alert: true });

  // Xóa mềm khoản chi → tổng về 0, cảnh báo tắt.
  seedSql(
    account.dbName,
    `UPDATE expenses SET deleted_at='2026-12-13T00:00:00Z' WHERE local_id=20;`,
  );
  expect(await read()).toMatchObject({
    actualSpendX100: '0',
    percent: 0,
    alert: false,
  });
});

test('ngân sách đã xóa mềm coi như chưa đặt', async () => {
  const guest = await openGuestProfile();
  const account = await linkGuestProfile('9007199254740993', guest);
  setBudgetTestProfile(account);
  seedSql(
    account.dbName,
    `INSERT INTO budgets(scope_type,scope_year,amount_x100,currency,alert_threshold_percent)
      VALUES('ANNUAL',2026,50000000,'VND',80);
    UPDATE budgets SET deleted_at='2026-12-13T00:00:00Z';`,
  );
  seedExpense(account.dbName, 20, null, 1000000, 'VND', '2026-12-12');
  const summary = await getBudgetSummary({
    profile: account,
    scope: { type: 'ANNUAL', scopeYear: 2026 },
    currency: 'VND',
  });
  expect(summary).toMatchObject({
    budgetAmountX100: null,
    actualSpendX100: '1000000',
    alert: null,
  });
});

test('khách thì lỗi LOGIN_REQUIRED', async () => {
  const guest = await openGuestProfile();
  await expectBudgetError(
    getBudgetSummary({
      profile: guest,
      scope: { type: 'ANNUAL', scopeYear: 2026 },
      currency: 'VND',
    }),
    'LOGIN_REQUIRED',
  );
});

test('dịp không tồn tại trong hồ sơ thì lỗi OCCURRENCE_NOT_FOUND', async () => {
  const guest = await openGuestProfile();
  const account = await linkGuestProfile('9007199254740993', guest);
  setBudgetTestProfile(account);
  await expectBudgetError(
    getBudgetSummary({
      profile: account,
      scope: { type: 'EVENT', occurrenceId: '9007199254740993' },
      currency: 'VND',
    }),
    'OCCURRENCE_NOT_FOUND',
  );
});

test('sai hồ sơ thì lỗi PROFILE_MISMATCH', async () => {
  const guest = await openGuestProfile();
  const account = await linkGuestProfile('9007199254740993', guest);
  setBudgetTestProfile(account);
  await expectBudgetError(
    getBudgetSummary({
      profile: { ...account, serverUserId: '9007199254740994' },
      scope: { type: 'ANNUAL', scopeYear: 2026 },
      currency: 'VND',
    }),
    'PROFILE_MISMATCH',
  );
});

test('hai hồ sơ có cùng ID dịp 9007199254740993 thì đọc đúng từng hồ sơ', async () => {
  const occurrenceId = '9007199254740993';
  const guestA = await openGuestProfile();
  const accountA = await linkGuestProfile('9007199254740993', guestA);
  const guestB = await openGuestProfile();
  const accountB = await linkGuestProfile('9007199254740994', guestB);

  seedOccurrence(accountA.dbName, occurrenceId, '2026-12-20');
  seedOccurrence(accountB.dbName, occurrenceId, '2026-12-20');
  seedSql(
    accountA.dbName,
    `INSERT INTO budgets(scope_type,occurrence_id,amount_x100,currency,alert_threshold_percent)
      VALUES('EVENT','${occurrenceId}',60000000,'VND',80);`,
  );
  seedSql(
    accountB.dbName,
    `INSERT INTO budgets(scope_type,occurrence_id,amount_x100,currency,alert_threshold_percent)
      VALUES('EVENT','${occurrenceId}',10000000,'VND',50);`,
  );
  seedExpense(accountA.dbName, 20, occurrenceId, 32000000, 'VND', '2026-12-12');
  seedExpense(accountB.dbName, 20, occurrenceId, 6000000, 'VND', '2026-12-12');

  // A không đọc ngân sách hay khoản chi của B dù trùng ID dịp từng chữ số.
  setBudgetTestProfile(accountA);
  const summaryA = await getBudgetSummary({
    profile: accountA,
    scope: { type: 'EVENT', occurrenceId },
    currency: 'VND',
  });
  expect(summaryA).toMatchObject({
    budgetAmountX100: '60000000',
    actualSpendX100: '32000000',
    alertThresholdPercent: 80,
    percent: 53.3,
    alert: false,
  });
  setBudgetTestProfile(accountB);
  const summaryB = await getBudgetSummary({
    profile: accountB,
    scope: { type: 'EVENT', occurrenceId },
    currency: 'VND',
  });
  expect(summaryB).toMatchObject({
    budgetAmountX100: '10000000',
    actualSpendX100: '6000000',
    alertThresholdPercent: 50,
    percent: 60,
    alert: true,
  });
});

test('thống kê SQLite giữ khoản chi khi người nhận bị xóa và khớp tổng tháng với tổng năm', async () => {
  const guest = await openGuestProfile();
  const account = await linkGuestProfile('9007199254740993', guest);
  setBudgetTestProfile(account);
  seedSql(
    account.dbName,
    `INSERT INTO recipients(local_id,name,relationship) VALUES(1,'Linh','FRIEND');
     INSERT INTO gifts(local_id,recipient_id,name,status,purchased_on)
       VALUES(2,1,'Quà sinh nhật','PURCHASED','2026-01-15');
     INSERT INTO expenses(local_id,gift_id,expense_type,amount_x100,currency,occurred_at)
       VALUES(3,2,'GIFT',100000,'VND','2026-01-15');
     INSERT INTO expenses(local_id,expense_type,amount_x100,currency,occurred_at)
       VALUES(4,'OTHER',250000,'VND','2026-02-10');
     INSERT INTO expenses(local_id,expense_type,amount_x100,currency,occurred_at)
       VALUES(5,'OTHER',900000,'VND','2025-12-10');
     UPDATE recipients SET deleted_at='2026-03-01T00:00:00Z' WHERE local_id=1;`,
  );

  const statistics = await getStatistics(account, 2026, '2026-01-01');
  const monthlyTotal = statistics.monthly.reduce(
    (total, month) => total + BigInt(month.amountX100),
    0n,
  );
  const annual = await getBudgetSummary({
    profile: account,
    scope: { type: 'ANNUAL', scopeYear: 2026 },
    currency: 'VND',
  });

  expect(statistics.monthly[0]?.amountX100).toBe('100000');
  expect(statistics.monthly[1]?.amountX100).toBe('250000');
  expect(statistics.monthly).toHaveLength(12);
  expect(statistics.relationships).toEqual([{ relationship: null, amountX100: '350000' }]);
  expect(monthlyTotal.toString()).toBe('350000');
  expect(annual.actualSpendX100).toBe('350000');
});
