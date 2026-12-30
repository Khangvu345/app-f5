/** @jest-environment node */
// Kiểm thử tích hợp Issue #16 trên SQLite thật: gọi saveBudget và
// getBudgetSummary qua đúng giao diện FE sẽ sử dụng, trên file hồ sơ thật
// do openGuestProfile / linkGuestProfile mở. Khoản chi và lần diễn ra được
// seed qua fixture budget-16 hoặc tạo bằng luồng quà và ghi nhận thực chi thật.
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as mockJoin } from 'node:path';
import { DatabaseSync as MockDatabaseSync } from 'node:sqlite';
import { Worker as MockWorker } from 'node:worker_threads';

import { getAnnualBudget } from '@/features/budget/api/budget.api';
import { getOccurrenceBudget } from '@/features/events/api/event-detail.api';
import { formatMoney } from '@/features/events/utils/format';
import {
  createGivenGift,
  createIdea,
  deleteGift,
  listOccurrenceOptions,
  transitionGift,
} from '@/features/gifts/api/gifts.api';
import { getOccurrenceStatistics } from '@/features/statistics/api/statistics.api';

import { BudgetError } from '../../types/budget';
import type { BudgetScope } from '../../types/budget';
import type { LocalProfile } from '../../types/local-storage';

import {
  addExpense,
  AMOUNT_300_000_VND,
  AMOUNT_400_000_VND,
  AMOUNT_450_000_VND,
  AMOUNT_500_000_VND,
  countBudgets,
  EVENT_ID,
  OCCURRENCE_A_ID,
  OCCURRENCE_B_ID,
  RECIPIENT_ID,
  seedBudget16Base,
  softDeleteExpense,
  updateExpenseAmount,
} from './__fixtures__/budget-16';
import { setBudgetTestProfile } from './__fixtures__/budget-auth';
import { getBudgetSummary } from './budget-read';
import { saveBudget } from './budget-write';
import { archiveExpense, saveExpense, updateGiftStatus } from './gifts';
import {
  linkGuestProfile,
  openAccountProfile,
  openGuestProfile,
  saveLocalAccountSettings,
} from './local-storage';

const mockNotify = jest.fn();
const mockPermissions = jest.fn();
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: () => mockPermissions(),
  scheduleNotificationAsync: (input: unknown) => mockNotify(input),
  setNotificationChannelAsync: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
}));

jest.mock('@/store/auth.store', () => jest.requireActual('./__fixtures__/budget-auth'));

jest.setTimeout(30000);

const mockDirectory = mkdtempSync(mockJoin(tmpdir(), 'giftmate-budget-16-'));
let mockAfterSpendRead: (() => void) | null = null;

async function* mockEachRow(result: Promise<unknown>) {
  yield* (await result) as object[];
}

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
      getFirstAsync: async (sql: string, ...params: (string | number | null)[]) => {
        const row = await call('first', sql, params);
        if (/FROM v_(annual|occurrence)_spend/.test(sql)) mockAfterSpendRead?.();
        return row;
      },
      // Expo SQLite chấp nhận cả mảng tham số và từng đối số riêng lẻ.
      getAllAsync: (sql: string, ...params: (string | number | null)[]) =>
        call('all', sql, Array.isArray(params[0]) ? params[0] : params),
      getEachAsync: (sql: string, ...params: (string | number | null)[]) =>
        mockEachRow(call('all', sql, params)),
      closeAsync: async () => {
        await call('close');
        await worker.terminate();
      },
    };
  },
}));

beforeEach(() => {
  mockAfterSpendRead = null;
  setBudgetTestProfile(null);
  for (const file of readdirSync(mockDirectory)) {
    rmSync(mockJoin(mockDirectory, file), { force: true });
  }
});

afterAll(() => rmSync(mockDirectory, { recursive: true, force: true }));

const annual = (scopeYear: number): BudgetScope => ({ type: 'ANNUAL', scopeYear });
const event = (occurrenceId: string): BudgetScope => ({ type: 'EVENT', occurrenceId });

// Mở một hồ sơ tài khoản mới tinh và seed dữ liệu nền #16 vào file của nó.
async function openSeededAccount(serverUserId: string): Promise<LocalProfile> {
  const guest = await openGuestProfile();
  const account = await linkGuestProfile(serverUserId, guest);
  const db = new MockDatabaseSync(mockJoin(mockDirectory, account.dbName));
  seedBudget16Base(db);
  db.close();
  setBudgetTestProfile(account);
  return account;
}

function openProfileDb(profile: LocalProfile): MockDatabaseSync {
  return new MockDatabaseSync(mockJoin(mockDirectory, profile.dbName));
}

it('M14 ưu tiên lần diễn ra gần nhất khi chọn dịp tặng lặp hằng năm', async () => {
  const profile = await openSeededAccount('1419');
  const db = openProfileDb(profile);
  try {
    const update = db.prepare(
      "UPDATE event_occurrences SET local_date = date('now', '+7 hours', ?) WHERE local_id = ?",
    );
    update.run('+3 days', OCCURRENCE_A_ID);
    update.run('+368 days', OCCURRENCE_B_ID);
  } finally {
    db.close();
  }
  const options = await listOccurrenceOptions(profile, RECIPIENT_ID);
  expect(options.map((option) => option.id)).toEqual([OCCURRENCE_A_ID, OCCURRENCE_B_ID]);
});

const sampleGift = {
  recipientId: RECIPIENT_ID,
  occurrenceId: OCCURRENCE_A_ID,
  name: 'Quà thử',
  note: null,
  givenOn: '2026-12-20',
  extraVnd: null,
  reaction: null,
};

test('M14: ghi thực chi, giảm rồi tăng lại, lưu trùng, tắt quyền và lỗi hệ điều hành', async () => {
  const profile = await openSeededAccount('1410');
  mockPermissions.mockReset().mockResolvedValue({ granted: true });
  mockNotify.mockReset();
  const db = openProfileDb(profile);
  db.prepare('UPDATE events SET default_budget_x100=? WHERE local_id=?').run(
    AMOUNT_500_000_VND,
    EVENT_ID,
  );
  db.close();
  const input = { ...sampleGift, amountVnd: 399999 };
  await createGivenGift(profile, input, 'm14-gift', true);
  expect(mockNotify).not.toHaveBeenCalled();
  const edit = (amount: number) =>
    saveExpense(
      profile,
      '1',
      'edit-14',
      {
        amount: String(amount),
        currency: 'VND',
        date: input.givenOn,
        type: 'GIFT',
        description: '',
        isCounted: true,
      },
      '1',
    );
  await edit(400000);
  expect(mockNotify).toHaveBeenCalledTimes(1);
  expect(mockNotify).toHaveBeenCalledWith(
    expect.objectContaining({
      content: { title: 'Đã chạm ngưỡng ngân sách', body: 'Mở GiftMate để xem chi tiết.' },
    }),
  );
  await expect(getOccurrenceBudget(profile, OCCURRENCE_A_ID)).resolves.toMatchObject({
    alert: true,
    percent: 80,
  });
  await expect(getOccurrenceStatistics(profile, OCCURRENCE_A_ID)).resolves.toMatchObject({
    alert: true,
    actualSpendX100: AMOUNT_400_000_VND,
    budgetAmountX100: AMOUNT_500_000_VND,
    alertThresholdPercent: 80,
  });
  await createGivenGift(profile, input, 'm14-gift', true);
  await edit(400000);
  await edit(450000);
  await edit(500000);
  expect(mockNotify).toHaveBeenCalledTimes(1);
  await saveLocalAccountSettings(profile, { notificationPrivacy: false });
  await edit(500001);
  await edit(600000);
  expect(mockNotify).toHaveBeenCalledTimes(2);
  expect(mockNotify).toHaveBeenLastCalledWith(
    expect.objectContaining({
      content: {
        title: 'Đã vượt ngân sách',
        body: expect.stringContaining('500.001 / 500.000 VND'),
      },
    }),
  );
  await edit(1);
  await edit(600000);
  expect(mockNotify).toHaveBeenCalledTimes(3);
  await edit(1);
  mockPermissions.mockResolvedValueOnce({ granted: false });
  await edit(400000);
  await saveLocalAccountSettings(profile, { remindersEnabled: false });
  await edit(600000);
  expect(mockNotify).toHaveBeenCalledTimes(3);
  await saveLocalAccountSettings(profile, { remindersEnabled: true });
  await edit(1);
  mockNotify.mockRejectedValueOnce(new Error('OS unavailable'));
  await edit(400000);
  expect(mockNotify).toHaveBeenCalledTimes(4);
  await expect(getOccurrenceBudget(profile, OCCURRENCE_A_ID)).resolves.toMatchObject({
    spent: 400000,
  });
  await archiveExpense(profile, '1', '1');
  await createGivenGift(profile, { ...input, amountVnd: 400000 }, 'm14-new', true);
  expect(mockNotify).toHaveBeenCalledTimes(5);
}, 120000);

test('M05: mua từ Sổ quà cập nhật ngân sách, thống kê và chỉ thông báo một lần', async () => {
  const profile = await openSeededAccount('1405');
  mockPermissions.mockReset().mockResolvedValue({ granted: true });
  mockNotify.mockReset();
  const db = openProfileDb(profile);
  db.prepare('UPDATE events SET default_budget_x100=? WHERE local_id=?').run(
    AMOUNT_500_000_VND,
    EVENT_ID,
  );
  db.prepare(
    "INSERT INTO gifts(local_id,recipient_id,occurrence_id,name,status) VALUES(7,?,?,'Quà','SELECTED')",
  ).run(RECIPIENT_ID, OCCURRENCE_A_ID);
  db.close();
  const date = '2026-12-20';
  const price = (amount: string) => ({
    amount,
    currency: 'VND',
    date,
    type: 'GIFT' as const,
    description: '',
    isCounted: true,
  });
  await saveExpense(profile, '7', 'deposit', price('300000'));
  expect(mockNotify).not.toHaveBeenCalled();
  await updateGiftStatus(profile, '7', 'PURCHASED', date, { key: 'buy', expense: price('400000') });
  expect(mockNotify).toHaveBeenCalledTimes(1);
  await updateGiftStatus(profile, '7', 'GIVEN', date);
  expect(mockNotify).toHaveBeenCalledTimes(1);
  await expect(getOccurrenceBudget(profile, OCCURRENCE_A_ID)).resolves.toMatchObject({
    spent: 400000,
    percent: 80,
  });
  await expect(getOccurrenceStatistics(profile, OCCURRENCE_A_ID)).resolves.toMatchObject({
    actualSpendX100: AMOUNT_400_000_VND,
  });
}, 60000);

test('M14: mở lại ngoại tuyến, hai hồ sơ trùng ID, đổi tài khoản lúc đang đọc quyền', async () => {
  mockPermissions.mockReset().mockResolvedValue({ granted: true });
  mockNotify.mockReset();
  const gift = { ...sampleGift, amountVnd: 400000 };
  for (const user of ['1412', '1413']) {
    const profile = await openSeededAccount(user);
    await saveBudget({
      profile,
      scope: event(OCCURRENCE_A_ID),
      currency: 'VND',
      amountX100: AMOUNT_500_000_VND,
    });
    await createGivenGift(profile, gift, 'm14-' + user, true);
    const reopened = await openAccountProfile(user);
    setBudgetTestProfile(reopened);
    await createGivenGift(reopened, gift, 'm14-' + user, true);
    const db = openProfileDb(reopened);
    const row = db
      .prepare("SELECT count(*) AS n FROM app_settings_local WHERE key LIKE 'budgetAlert:%'")
      .get();
    db.close();
    expect(row?.n).toBe(1);
  }
  expect(mockNotify).toHaveBeenCalledTimes(2);
  const first = await openAccountProfile('1412');
  setBudgetTestProfile(first);
  mockPermissions.mockImplementationOnce(async () => {
    setBudgetTestProfile(null);
    return { granted: true };
  });
  await createGivenGift(first, gift, 'm14-switch', true);
  expect(mockPermissions).toHaveBeenCalledTimes(3);
  expect(mockNotify).toHaveBeenCalledTimes(2);
}, 60000);

test('M14: cùng thực chi chỉ cảnh báo năm, mức riêng của dịp chưa chạm ngưỡng', async () => {
  const profile = await openSeededAccount('1411');
  mockPermissions.mockReset().mockResolvedValue({ granted: true });
  mockNotify.mockReset();
  await saveLocalAccountSettings(profile, { notificationPrivacy: false });
  await saveBudget({
    profile,
    scope: event(OCCURRENCE_A_ID),
    currency: 'VND',
    amountX100: '70000000',
  });
  await saveBudget({
    profile,
    scope: annual(2026),
    currency: 'VND',
    amountX100: AMOUNT_500_000_VND,
  });
  await createIdea(profile, {
    recipientId: RECIPIENT_ID,
    occurrenceId: OCCURRENCE_A_ID,
    name: 'Test',
    category: null,
    estimatedVnd: 800000,
    note: null,
    productUrl: null,
  });
  expect(mockNotify).not.toHaveBeenCalled();
  await transitionGift(profile, '1', { to: 'SELECTED', date: sampleGift.givenOn });
  await transitionGift(profile, '1', {
    to: 'PURCHASED',
    date: sampleGift.givenOn,
    amountVnd: 400000,
  });
  expect(mockNotify).toHaveBeenCalledTimes(1);
  expect(mockNotify.mock.calls[0][0].content.body).toContain('Ngân sách năm 2026');
  await expect(getOccurrenceBudget(profile, OCCURRENCE_A_ID)).resolves.toMatchObject({
    spent: 400000,
    alert: false,
  });
});

test('M14: thông báo khớp Chi tiết và Thống kê khi dịp đặt ngưỡng riêng 90%', async () => {
  const profile = await openSeededAccount('1414');
  mockPermissions.mockReset().mockResolvedValue({ granted: true });
  mockNotify.mockReset();
  await saveLocalAccountSettings(profile, { notificationPrivacy: false });
  await saveBudget({
    profile,
    scope: event(OCCURRENCE_A_ID),
    currency: 'VND',
    amountX100: AMOUNT_500_000_VND,
    alertThresholdPercent: 90,
  });
  for (const amountVnd of [400000, 50000]) {
    await createGivenGift(profile, { ...sampleGift, amountVnd }, 'm14-90-' + amountVnd, true);
    const isAtThreshold = amountVnd === 50000;
    const expected = {
      actualSpendX100: isAtThreshold ? AMOUNT_450_000_VND : AMOUNT_400_000_VND,
      alertThresholdPercent: 90,
      alert: isAtThreshold,
    };
    await expect(getOccurrenceBudget(profile, OCCURRENCE_A_ID)).resolves.toMatchObject(expected);
    await expect(getOccurrenceStatistics(profile, OCCURRENCE_A_ID)).resolves.toMatchObject(
      expected,
    );
    expect(mockNotify).toHaveBeenCalledTimes(isAtThreshold ? 1 : 0);
  }
  expect(mockNotify.mock.calls[0][0].content.body).toContain('ngưỡng 90%');
}, 60000);

test('M14: chi tiết và lớp ngân sách ưu tiên mức riêng, mặc định chỉ dùng cho VND', async () => {
  const profile = await openSeededAccount('1401');
  const db = openProfileDb(profile);
  db.prepare('UPDATE events SET default_budget_x100=? WHERE local_id=?').run(
    AMOUNT_500_000_VND,
    EVENT_ID,
  );
  db.close();
  const scope = event(OCCURRENCE_A_ID);
  await expect(getBudgetSummary({ profile, scope, currency: 'VND' })).resolves.toMatchObject({
    budgetAmountX100: AMOUNT_500_000_VND,
    alertThresholdPercent: 80,
    alert: false,
  });
  await expect(getBudgetSummary({ profile, scope, currency: 'USD' })).resolves.toMatchObject({
    budgetAmountX100: null,
  });
  await saveBudget({ profile, scope, currency: 'VND', amountX100: '70000000' });
  await expect(getOccurrenceBudget(profile, OCCURRENCE_A_ID)).resolves.toMatchObject({
    planned: 700000,
  });
  await expect(getOccurrenceBudget(profile, OCCURRENCE_B_ID)).resolves.toMatchObject({
    planned: 500000,
  });
});

test('ngưỡng 500.000 VND, 80%: 300.000 chưa báo, 399.999 chưa báo, 400.000 bắt đầu báo, 450.000 báo', async () => {
  const profile = await openSeededAccount('1001');
  await saveBudget({
    profile,
    scope: annual(2026),
    amountX100: AMOUNT_500_000_VND,
    currency: 'VND',
  });
  const db = openProfileDb(profile);
  addExpense(db, { localId: '1', amountX100: AMOUNT_300_000_VND, occurredAt: '2026-12-01' });
  db.close();
  let summary = await getBudgetSummary({ profile, scope: annual(2026), currency: 'VND' });
  expect(summary).toEqual({
    scope: annual(2026),
    currency: 'VND',
    budgetAmountX100: AMOUNT_500_000_VND,
    actualSpendX100: AMOUNT_300_000_VND,
    alertThresholdPercent: 80,
    percent: 60,
    alert: false,
  });

  // Thêm 99.999 VND nữa: tổng 399.999, dưới ngưỡng, hiển thị 79.9% (cắt bỏ phần lẻ).
  const db2 = openProfileDb(profile);
  addExpense(db2, { localId: '2', amountX100: '9999900', occurredAt: '2026-12-02' });
  db2.close();
  summary = await getBudgetSummary({ profile, scope: annual(2026), currency: 'VND' });
  expect(summary.actualSpendX100).toBe('39999900');
  expect(summary.percent).toBe(79.9);
  expect(summary.alert).toBe(false);

  // Thêm đúng 1 VND: tổng 400.000, chạm ngưỡng, bắt đầu cảnh báo.
  const db3 = openProfileDb(profile);
  addExpense(db3, { localId: '3', amountX100: '100', occurredAt: '2026-12-03' });
  db3.close();
  summary = await getBudgetSummary({ profile, scope: annual(2026), currency: 'VND' });
  expect(summary.actualSpendX100).toBe(AMOUNT_400_000_VND);
  expect(summary.percent).toBe(80);
  expect(summary.alert).toBe(true);

  // Thêm 50.000 VND nữa: tổng 450.000, 90%, vẫn cảnh báo.
  const db4 = openProfileDb(profile);
  addExpense(db4, { localId: '4', amountX100: '5000000', occurredAt: '2026-12-04' });
  db4.close();
  summary = await getBudgetSummary({ profile, scope: annual(2026), currency: 'VND' });
  expect(summary.actualSpendX100).toBe(AMOUNT_450_000_VND);
  expect(summary.percent).toBe(90);
  expect(summary.alert).toBe(true);
});

test('đổi ngưỡng riêng rồi sửa số tiền ngân sách: giữ ngưỡng mới, chỉ một bản ghi', async () => {
  const profile = await openSeededAccount('1002');
  const created = await saveBudget({
    profile,
    scope: annual(2026),
    amountX100: AMOUNT_500_000_VND,
    currency: 'VND',
    alertThresholdPercent: 90,
  });
  expect(created.alertThresholdPercent).toBe(90);
  const updated = await saveBudget({
    profile,
    scope: annual(2026),
    amountX100: '60000000',
    currency: 'VND',
  });
  expect(updated.alertThresholdPercent).toBe(90);
  expect(updated.amountX100).toBe('60000000');
  expect(updated.budgetId).toBe(created.budgetId);
  // Đổi đồng tiền cũng là cập nhật cùng bản ghi, không thêm bản ghi mới.
  await saveBudget({
    profile,
    scope: annual(2026),
    amountX100: '60000000',
    currency: 'USD',
  });
  const db = openProfileDb(profile);
  expect(countBudgets(db)).toBe(1);
  expect(db.prepare('SELECT currency FROM budgets').get()?.currency).toBe('USD');
  db.close();
});

test('hai lần diễn ra của cùng sự kiện và một khoản ngoài dịp: mỗi dịp chỉ nhận phần chi của mình', async () => {
  const profile = await openSeededAccount('1003');
  const db = openProfileDb(profile);
  addExpense(db, {
    localId: '1',
    occurrenceId: OCCURRENCE_A_ID,
    amountX100: '10000000',
    occurredAt: '2026-12-20',
  });
  addExpense(db, {
    localId: '2',
    occurrenceId: OCCURRENCE_B_ID,
    amountX100: '20000000',
    occurredAt: '2026-12-21',
  });
  // Khoản ngoài dịp: không tính vào dịp nào, nhưng tính vào tổng năm.
  addExpense(db, { localId: '3', amountX100: '5000000', occurredAt: '2026-12-22' });
  // Khoản bị loại khỏi tổng thực chi (theo #14) không được tính vào đâu.
  addExpense(db, {
    localId: '4',
    occurrenceId: OCCURRENCE_A_ID,
    amountX100: '7000000',
    occurredAt: '2026-12-23',
    counted: false,
  });
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  db.close();

  await saveBudget({
    profile,
    scope: event(OCCURRENCE_A_ID),
    amountX100: '20000000',
    currency: 'VND',
  });
  const summaryA = await getBudgetSummary({
    profile,
    scope: event(OCCURRENCE_A_ID),
    currency: 'VND',
  });
  expect(summaryA.actualSpendX100).toBe('10000000');
  expect(summaryA.percent).toBe(50);
  expect(summaryA.alert).toBe(false);
  const summaryB = await getBudgetSummary({
    profile,
    scope: event(OCCURRENCE_B_ID),
    currency: 'VND',
  });
  expect(summaryB.actualSpendX100).toBe('20000000');
  expect(summaryB.budgetAmountX100).toBeNull();
  expect(summaryB.percent).toBeNull();
  expect(summaryB.alert).toBeNull();
  // Tổng năm nhận đủ các khoản hợp lệ, mỗi khoản một lần: 100.000 + 200.000 + 50.000.
  const summaryYear = await getBudgetSummary({ profile, scope: annual(2026), currency: 'VND' });
  expect(summaryYear.actualSpendX100).toBe('35000000');
  expect(summaryYear.budgetAmountX100).toBeNull();
});

test('cùng kỳ nhưng có VND và USD: không cộng lẫn tiền, xem được tổng USD khi chưa đặt ngân sách USD', async () => {
  const profile = await openSeededAccount('1004');
  await saveBudget({
    profile,
    scope: annual(2026),
    amountX100: AMOUNT_500_000_VND,
    currency: 'VND',
  });
  const db = openProfileDb(profile);
  addExpense(db, {
    localId: '1',
    amountX100: '10000000',
    currency: 'VND',
    occurredAt: '2026-12-01',
  });
  addExpense(db, { localId: '2', amountX100: '10000', currency: 'USD', occurredAt: '2026-12-01' });
  db.close();
  const summaryVnd = await getBudgetSummary({ profile, scope: annual(2026), currency: 'VND' });
  expect(summaryVnd.budgetAmountX100).toBe(AMOUNT_500_000_VND);
  expect(summaryVnd.actualSpendX100).toBe('10000000');
  expect(summaryVnd.percent).toBe(20);
  expect(summaryVnd.alert).toBe(false);
  const summaryUsd = await getBudgetSummary({ profile, scope: annual(2026), currency: 'USD' });
  expect(summaryUsd.budgetAmountX100).toBeNull();
  expect(summaryUsd.actualSpendX100).toBe('10000');
  expect(summaryUsd.alertThresholdPercent).toBeNull();
  expect(summaryUsd.percent).toBeNull();
  expect(summaryUsd.alert).toBeNull();
});

test('chưa có chi, chưa đặt ngân sách, sửa hoặc bỏ khoản đã tính: phân biệt tổng 0 với chưa có ngân sách', async () => {
  const profile = await openSeededAccount('1005');
  // Chưa có chi, chưa đặt ngân sách: tổng 0 nhưng ngân sách null.
  let summary = await getBudgetSummary({ profile, scope: annual(2027), currency: 'VND' });
  expect(summary.actualSpendX100).toBe('0');
  expect(summary.budgetAmountX100).toBeNull();
  expect(summary.percent).toBeNull();
  expect(summary.alert).toBeNull();

  // Đặt ngân sách khi chưa có chi: tổng 0, phần trăm 0, chưa cảnh báo.
  await saveBudget({
    profile,
    scope: annual(2027),
    amountX100: AMOUNT_500_000_VND,
    currency: 'VND',
  });
  summary = await getBudgetSummary({ profile, scope: annual(2027), currency: 'VND' });
  expect(summary.actualSpendX100).toBe('0');
  expect(summary.percent).toBe(0);
  expect(summary.alert).toBe(false);

  // Chi 450.000 thì cảnh báo; sửa khoản xuống 100.000 thì cảnh báo tắt.
  const db = openProfileDb(profile);
  addExpense(db, { localId: '1', amountX100: AMOUNT_450_000_VND, occurredAt: '2027-01-05' });
  db.close();
  summary = await getBudgetSummary({ profile, scope: annual(2027), currency: 'VND' });
  expect(summary.alert).toBe(true);
  expect(summary.percent).toBe(90);
  const db2 = openProfileDb(profile);
  updateExpenseAmount(db2, '1', '10000000');
  db2.close();
  summary = await getBudgetSummary({ profile, scope: annual(2027), currency: 'VND' });
  expect(summary.actualSpendX100).toBe('10000000');
  expect(summary.percent).toBe(20);
  expect(summary.alert).toBe(false);

  // Bỏ khoản chi đã tính: tổng về 0, ngân sách vẫn còn, phân biệt được với chưa đặt ngân sách.
  const db3 = openProfileDb(profile);
  softDeleteExpense(db3, '1');
  db3.close();
  summary = await getBudgetSummary({ profile, scope: annual(2027), currency: 'VND' });
  expect(summary.actualSpendX100).toBe('0');
  expect(summary.budgetAmountX100).toBe(AMOUNT_500_000_VND);
  expect(summary.percent).toBe(0);
  expect(summary.alert).toBe(false);
});

test('hai hồ sơ có cùng ID dịp 9007199254740993: giữ đúng từng chữ số, cách ly A/B, đóng mở lại vẫn đúng', async () => {
  const profileA = await openSeededAccount('2001');
  const profileB = await openSeededAccount('2002');
  expect(profileA.dbName).not.toBe(profileB.dbName);
  // Khách chưa đăng nhập gọi tính năng ngân sách thì bị chặn, không ghi được.
  const guest = await openGuestProfile();
  await expect(
    saveBudget({
      profile: guest,
      scope: event(OCCURRENCE_A_ID),
      amountX100: AMOUNT_500_000_VND,
      currency: 'VND',
    }),
  ).rejects.toBeInstanceOf(BudgetError);
  await expect(
    saveBudget({
      profile: guest,
      scope: event(OCCURRENCE_A_ID),
      amountX100: AMOUNT_500_000_VND,
      currency: 'VND',
    }),
  ).rejects.toMatchObject({ code: 'LOGIN_REQUIRED' });

  // Cùng một ID dịp nhưng ngân sách và thực chi khác nhau ở từng hồ sơ.
  setBudgetTestProfile(profileA);
  await saveBudget({
    profile: profileA,
    scope: event(OCCURRENCE_A_ID),
    amountX100: AMOUNT_500_000_VND,
    currency: 'VND',
  });
  setBudgetTestProfile(profileB);
  await saveBudget({
    profile: profileB,
    scope: event(OCCURRENCE_A_ID),
    amountX100: '10000000',
    currency: 'VND',
  });
  const dbA = openProfileDb(profileA);
  addExpense(dbA, {
    localId: '1',
    occurrenceId: OCCURRENCE_A_ID,
    amountX100: AMOUNT_300_000_VND,
    occurredAt: '2026-12-20',
  });
  expect(dbA.prepare('SELECT CAST(local_id AS TEXT) AS id FROM event_occurrences').get()?.id).toBe(
    OCCURRENCE_A_ID,
  );
  dbA.close();
  const dbB = openProfileDb(profileB);
  addExpense(dbB, {
    localId: '1',
    occurrenceId: OCCURRENCE_A_ID,
    amountX100: '5000000',
    occurredAt: '2026-12-20',
  });
  expect(dbB.prepare('SELECT CAST(local_id AS TEXT) AS id FROM event_occurrences').get()?.id).toBe(
    OCCURRENCE_A_ID,
  );
  dbB.close();

  setBudgetTestProfile(profileA);
  const summaryA = await getBudgetSummary({
    profile: profileA,
    scope: event(OCCURRENCE_A_ID),
    currency: 'VND',
  });
  expect(summaryA.budgetAmountX100).toBe(AMOUNT_500_000_VND);
  expect(summaryA.actualSpendX100).toBe(AMOUNT_300_000_VND);
  expect(summaryA.percent).toBe(60);
  expect(summaryA.alert).toBe(false);
  setBudgetTestProfile(profileB);
  const summaryB = await getBudgetSummary({
    profile: profileB,
    scope: event(OCCURRENCE_A_ID),
    currency: 'VND',
  });
  expect(summaryB.budgetAmountX100).toBe('10000000');
  expect(summaryB.actualSpendX100).toBe('5000000');
  expect(summaryB.percent).toBe(50);
  expect(summaryB.alert).toBe(false);

  // Đóng và mở lại file lúc offline (không có mạng trong cả quá trình test):
  // mở lại hồ sơ A bằng openAccountProfile rồi đọc lại, kết quả phải như cũ.
  const reopenedA = await openAccountProfile('2001');
  expect(reopenedA.dbName).toBe(profileA.dbName);
  setBudgetTestProfile(reopenedA);
  const summaryAgain = await getBudgetSummary({
    profile: reopenedA,
    scope: event(OCCURRENCE_A_ID),
    currency: 'VND',
  });
  expect(summaryAgain).toEqual(summaryA);
  // Dữ liệu nền của lần diễn ra vẫn đủ 64 bit sau khi mở lại.
  const dbAgain = openProfileDb(reopenedA);
  expect(
    dbAgain
      .prepare(
        'SELECT CAST(local_id AS TEXT) AS id FROM event_occurrences WHERE local_id = 9007199254740993',
      )
      .get()?.id,
  ).toBe(OCCURRENCE_A_ID);
  expect(dbAgain.prepare('SELECT count(*) AS count FROM events').get()?.count).toBe(1);
  expect(dbAgain.prepare('SELECT CAST(local_id AS TEXT) AS id FROM events').get()?.id).toBe(
    EVENT_ID,
  );
  expect(dbAgain.prepare('SELECT CAST(local_id AS TEXT) AS id FROM recipients').get()?.id).toBe(
    RECIPIENT_ID,
  );
  dbAgain.close();
});

test('tham chiếu A cũ bị chặn sau khi chuyển sang B hoặc đăng xuất', async () => {
  const a = await openSeededAccount('101');
  const b = await openSeededAccount('102');
  const request = { profile: a, scope: annual(2026), currency: 'VND' };
  async function expectBlocked(code: string) {
    await expect(saveBudget({ ...request, amountX100: '100' })).rejects.toMatchObject({ code });
    await expect(getBudgetSummary(request)).rejects.toMatchObject({ code });
  }
  setBudgetTestProfile(b);
  await expectBlocked('PROFILE_MISMATCH');
  setBudgetTestProfile(null);
  await expectBlocked('LOGIN_REQUIRED');
  for (const profile of [a, b]) {
    const db = openProfileDb(profile);
    expect(countBudgets(db)).toBe(0);
    db.close();
  }
});

test('Trang chủ và chi tiết dịp từ chối Khách và hồ sơ cũ, cách ly Free và Premium', async () => {
  const a = await openSeededAccount('201');
  const b = await openSeededAccount('202');
  const guest = await openGuestProfile();
  setBudgetTestProfile(guest);
  await expect(getAnnualBudget(guest, 2026)).rejects.toMatchObject({ code: 'LOGIN_REQUIRED' });
  await expect(getOccurrenceBudget(guest, OCCURRENCE_A_ID)).rejects.toMatchObject({
    code: 'LOGIN_REQUIRED',
  });

  for (const { profile, plan, amount, spent } of [
    { profile: a, plan: 'FREE', amount: 500000, spent: 300000 },
    { profile: b, plan: 'PREMIUM', amount: 100000, spent: 60000 },
  ] as const) {
    setBudgetTestProfile(profile, plan);
    for (const scope of [annual(2026), event(OCCURRENCE_A_ID)]) {
      await saveBudget({ profile, scope, currency: 'VND', amountX100: String(amount * 100) });
    }
    const db = openProfileDb(profile);
    addExpense(db, {
      localId: '1',
      occurrenceId: OCCURRENCE_A_ID,
      amountX100: String(spent * 100),
      occurredAt: '2026-12-20',
    });
    db.close();

    await expect(getAnnualBudget(profile, 2026)).resolves.toEqual({
      amount,
      spent,
      budgetAmountX100: String(amount * 100),
      actualSpendX100: String(spent * 100),
      percent: 60,
      alert: false,
    });
    await expect(getOccurrenceBudget(profile, OCCURRENCE_A_ID)).resolves.toEqual({
      planned: amount,
      spent,
      budgetAmountX100: String(amount * 100),
      actualSpendX100: String(spent * 100),
      alertThresholdPercent: 80,
      percent: 60,
      alert: false,
    });
  }
  await expect(getAnnualBudget(a, 2026)).rejects.toMatchObject({ code: 'PROFILE_MISMATCH' });
  await expect(getOccurrenceBudget(a, OCCURRENCE_A_ID)).rejects.toMatchObject({
    code: 'PROFILE_MISMATCH',
  });
});

test('cả hai đường đọc từ chối kết quả SQLite nếu đổi tài khoản hoặc đăng xuất trong lúc đọc', async () => {
  const a = await openSeededAccount('203');
  const b = await openSeededAccount('204');
  for (const read of [
    () => getAnnualBudget(a, 2026),
    () => getOccurrenceBudget(a, OCCURRENCE_A_ID),
  ]) {
    setBudgetTestProfile(a);
    mockAfterSpendRead = () => setBudgetTestProfile(b, 'PREMIUM');
    await expect(read()).rejects.toMatchObject({ code: 'PROFILE_MISMATCH' });

    setBudgetTestProfile(a);
    mockAfterSpendRead = () => setBudgetTestProfile(null);
    await expect(read()).rejects.toMatchObject({ code: 'LOGIN_REQUIRED' });
  }
});

test('đọc ngân sách ngay sau giao dịch quà thật, phân nhóm theo kỳ, dịp và đồng tiền', async () => {
  const profile = await openSeededAccount('205');
  await expect(getAnnualBudget(profile, 2028)).resolves.toEqual({
    amount: null,
    spent: 0,
    budgetAmountX100: null,
    actualSpendX100: '0',
    percent: null,
    alert: null,
  });
  for (const scope of [annual(2026), event(OCCURRENCE_A_ID)]) {
    await saveBudget({ profile, scope, amountX100: AMOUNT_500_000_VND, currency: 'VND' });
  }
  await expect(getAnnualBudget(profile, 2026)).resolves.toMatchObject({
    actualSpendX100: '0',
    percent: 0,
    alert: false,
  });

  const gift = {
    recipientId: RECIPIENT_ID,
    occurrenceId: OCCURRENCE_A_ID,
    name: 'Quà thử ngân sách',
    note: null,
  };
  await createIdea(profile, { ...gift, category: null, estimatedVnd: null, productUrl: null });
  await transitionGift(profile, '1', { to: 'SELECTED', date: '2026-12-20' });
  await transitionGift(profile, '1', { to: 'PURCHASED', date: '2026-12-20', amountVnd: 300000 });
  async function expectBoth(spent: number, percent: number, isAlert: boolean) {
    const expected = { actualSpendX100: String(spent * 100), percent, alert: isAlert };
    await expect(getAnnualBudget(profile, 2026)).resolves.toMatchObject(expected);
    await expect(getOccurrenceBudget(profile, OCCURRENCE_A_ID)).resolves.toMatchObject(expected);
  }
  await expectBoth(300000, 60, false);
  await transitionGift(profile, '1', { to: 'GIVEN', date: '2026-12-20', amountVnd: 399999 });
  await expectBoth(399999, 79.9, false);

  const givenGift = { ...gift, givenOn: '2026-12-20', extraVnd: null, reaction: null };
  await createGivenGift(profile, { ...givenGift, amountVnd: 1 }, 'budget-given-1', true);
  await expectBoth(400000, 80, true);
  await createGivenGift(profile, { ...givenGift, amountVnd: 50000 }, 'budget-given-2', true);
  await expectBoth(450000, 90, true);

  await createGivenGift(
    profile,
    {
      ...givenGift,
      occurrenceId: OCCURRENCE_B_ID,
      givenOn: '2027-01-10',
      amountVnd: 200000,
    },
    'budget-given-3',
    true,
  );
  await createGivenGift(
    profile,
    { ...givenGift, occurrenceId: null, amountVnd: 25000 },
    'budget-given-4',
    true,
  );
  const db = openProfileDb(profile);
  // Màn hình quà ghi VND. Dùng SQLite tạo thêm khoản USD để kiểm tra cách ly đồng tiền.
  addExpense(db, {
    localId: '100',
    occurrenceId: OCCURRENCE_A_ID,
    amountX100: '1500',
    currency: 'USD',
    occurredAt: '2026-12-20',
  });
  db.close();

  await expect(getAnnualBudget(profile, 2026)).resolves.toMatchObject({
    actualSpendX100: '47500000',
  });
  await expect(getAnnualBudget(profile, 2027)).resolves.toEqual({
    amount: null,
    spent: 200000,
    budgetAmountX100: null,
    actualSpendX100: '20000000',
    percent: null,
    alert: null,
  });
  await expect(getOccurrenceBudget(profile, OCCURRENCE_B_ID)).resolves.toEqual({
    planned: null,
    spent: 200000,
    budgetAmountX100: null,
    actualSpendX100: '20000000',
    alertThresholdPercent: null,
    percent: null,
    alert: null,
  });
  await expect(getOccurrenceBudget(profile, OCCURRENCE_A_ID)).resolves.toMatchObject({
    actualSpendX100: '45000000',
  });
  for (const scope of [annual(2026), event(OCCURRENCE_A_ID)]) {
    await expect(getBudgetSummary({ profile, scope, currency: 'USD' })).resolves.toMatchObject({
      actualSpendX100: '1500',
      budgetAmountX100: null,
      percent: null,
      alert: null,
    });
  }

  await transitionGift(profile, '1', { to: 'RETURNED', date: '2026-12-20' });
  await deleteGift(profile, '5');
  const reopened = await openAccountProfile('205');
  setBudgetTestProfile(reopened);
  await expect(getAnnualBudget(reopened, 2026)).resolves.toMatchObject({
    actualSpendX100: '5000100',
    percent: 10,
    alert: false,
  });
  await expect(getOccurrenceBudget(reopened, OCCURRENCE_A_ID)).resolves.toMatchObject({
    actualSpendX100: '5000100',
    percent: 10,
    alert: false,
  });
});

test('chi tiết, thống kê và lớp đọc dùng cùng ngân sách mặc định và cùng ngưỡng 80%', async () => {
  const profile = await openSeededAccount('207');
  function setEventDefault(amountX100: string) {
    const db = openProfileDb(profile);
    try {
      db.prepare('UPDATE events SET default_budget_x100 = ? WHERE local_id = ?').run(
        amountX100,
        EVENT_ID,
      );
    } finally {
      db.close();
    }
  }
  setEventDefault(AMOUNT_500_000_VND);
  const db = openProfileDb(profile);
  try {
    for (const [localId, occurrenceId] of [
      ['1', OCCURRENCE_A_ID],
      ['2', OCCURRENCE_B_ID],
    ]) {
      addExpense(db, {
        localId,
        occurrenceId,
        amountX100: AMOUNT_400_000_VND,
        occurredAt: '2026-12-20',
      });
    }
  } finally {
    db.close();
  }

  const scope = event(OCCURRENCE_A_ID);
  const inherited = {
    budgetAmountX100: AMOUNT_500_000_VND,
    actualSpendX100: AMOUNT_400_000_VND,
    alertThresholdPercent: 80,
    percent: 80,
    alert: true,
  };
  await expect(getOccurrenceBudget(profile, OCCURRENCE_A_ID)).resolves.toMatchObject({
    planned: 500000,
    ...inherited,
  });
  await expect(getOccurrenceStatistics(profile, OCCURRENCE_A_ID)).resolves.toMatchObject(inherited);
  await expect(getBudgetSummary({ profile, scope, currency: 'VND' })).resolves.toMatchObject(
    inherited,
  );

  await saveBudget({ profile, scope, amountX100: '70000000', currency: 'VND' });
  setEventDefault('60000000');

  const override = { ...inherited, budgetAmountX100: '70000000', percent: 57.1, alert: false };
  await expect(getOccurrenceBudget(profile, OCCURRENCE_A_ID)).resolves.toMatchObject(override);
  await expect(getOccurrenceStatistics(profile, OCCURRENCE_A_ID)).resolves.toMatchObject(override);
  await expect(getOccurrenceStatistics(profile, OCCURRENCE_B_ID)).resolves.toMatchObject({
    ...inherited,
    budgetAmountX100: '60000000',
    percent: 66.6,
    alert: false,
  });
  await expect(
    getBudgetSummary({ profile, scope: annual(2026), currency: 'VND' }),
  ).resolves.toMatchObject({ budgetAmountX100: null, actualSpendX100: '80000000', alert: null });
});

test('ngân sách kế thừa giữ nguyên _x100 và chỉ cảnh báo khi thực chi chạm ngưỡng', async () => {
  const profile = await openSeededAccount('208');
  const budgetAmountX100 = '900719925474099350';
  const db = openProfileDb(profile);
  try {
    db.prepare('UPDATE events SET default_budget_x100 = ? WHERE local_id = ?').run(
      budgetAmountX100,
      EVENT_ID,
    );
    addExpense(db, {
      localId: '1',
      occurrenceId: OCCURRENCE_A_ID,
      amountX100: '720575940379279479',
      occurredAt: '2026-12-20',
    });
    const scope = event(OCCURRENCE_A_ID);
    await expect(getBudgetSummary({ profile, scope, currency: 'VND' })).resolves.toMatchObject({
      budgetAmountX100,
      actualSpendX100: '720575940379279479',
      percent: 79.9,
      alert: false,
    });
    updateExpenseAmount(db, '1', '720575940379279480');
    await expect(getBudgetSummary({ profile, scope, currency: 'VND' })).resolves.toMatchObject({
      budgetAmountX100,
      actualSpendX100: '720575940379279480',
      percent: 80,
      alert: true,
    });
    await expect(getBudgetSummary({ profile, scope, currency: 'USD' })).resolves.toMatchObject({
      budgetAmountX100: null,
      percent: null,
      alert: null,
    });
  } finally {
    db.close();
  }
});

test('Trang chủ và chi tiết dịp giữ nguyên số tiền lớn rồi hiển thị chính xác theo VND', async () => {
  const profile = await openSeededAccount('206');
  const budgetAmountX100 = '900719925474099350';
  const actualSpendX100 = '900719925474099349';
  for (const scope of [annual(2026), event(OCCURRENCE_A_ID)]) {
    await saveBudget({ profile, scope, amountX100: budgetAmountX100, currency: 'VND' });
  }
  const db = openProfileDb(profile);
  addExpense(db, {
    localId: '1',
    occurrenceId: OCCURRENCE_A_ID,
    amountX100: actualSpendX100,
    occurredAt: '2026-12-20',
  });
  db.close();

  const budgets = await Promise.all([
    getAnnualBudget(profile, 2026),
    getOccurrenceBudget(profile, OCCURRENCE_A_ID),
  ]);
  for (const budget of budgets) {
    expect(budget).toMatchObject({ budgetAmountX100, actualSpendX100 });
    expect(formatMoney(0, budget.budgetAmountX100)).toBe('9.007.199.254.740.994đ');
    expect(formatMoney(budget.spent, budget.actualSpendX100)).toBe('9.007.199.254.740.993đ');
  }
});

test('tổng vượt INTEGER 64 bit vẫn chính xác theo năm, dịp và đồng tiền', async () => {
  const profile = await openSeededAccount('103');
  const db = openProfileDb(profile);
  for (let i = 1; i <= 10; i++) {
    addExpense(db, {
      localId: String(i),
      occurrenceId: OCCURRENCE_A_ID,
      amountX100: '999999999999999999',
      occurredAt: '2026-12-20',
    });
  }
  addExpense(db, { localId: '11', amountX100: '1', occurredAt: '2026-12-20' });
  addExpense(db, {
    localId: '12',
    occurrenceId: OCCURRENCE_A_ID,
    currency: 'USD',
    amountX100: '7',
    occurredAt: '2026-12-20',
  });
  addExpense(db, {
    localId: '13',
    occurrenceId: OCCURRENCE_A_ID,
    counted: false,
    amountX100: '3',
    occurredAt: '2026-12-20',
  });
  db.close();
  const occurrence = { profile, scope: event(OCCURRENCE_A_ID), currency: 'VND' };
  await saveBudget({ ...occurrence, amountX100: '999999999999999999' });
  expect(await getBudgetSummary(occurrence)).toMatchObject({
    actualSpendX100: '9999999999999999990',
    alert: true,
    percent: 1000,
  });
  expect(await getBudgetSummary({ ...occurrence, scope: annual(2026) })).toMatchObject({
    actualSpendX100: '9999999999999999991',
  });
});
