import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import type { LocalProfile } from '@/types/local-storage';

import { withBudgetAlerts } from './budget-alerts';
import { guardedCreate, requireAccount, withActiveProfile } from './local-storage';

export type GiftStatus =
  'IDEA' | 'CONSIDERING' | 'SELECTED' | 'PURCHASED' | 'GIVEN' | 'RETURNED' | 'CANCELLED';
export const STATUS_NAMES: Record<GiftStatus, string> = {
  IDEA: 'Ý tưởng',
  CONSIDERING: 'Đang cân nhắc',
  SELECTED: 'Đã chọn',
  PURCHASED: 'Đã mua',
  GIVEN: 'Đã tặng',
  RETURNED: 'Đã trả',
  CANCELLED: 'Đã hủy',
};
export const NEXT_STATUS: Record<GiftStatus, readonly GiftStatus[]> = {
  IDEA: ['CONSIDERING', 'SELECTED', 'CANCELLED'],
  CONSIDERING: ['IDEA', 'SELECTED', 'CANCELLED'],
  SELECTED: ['CONSIDERING', 'PURCHASED', 'CANCELLED'],
  PURCHASED: ['GIVEN', 'RETURNED', 'CANCELLED'],
  GIVEN: ['RETURNED'],
  RETURNED: [],
  CANCELLED: [],
};
export interface Choice {
  id: string;
  name: string;
}
export interface Occasion extends Choice {
  recipientId: string;
}
export interface Idea {
  recipientId: string;
  occurrenceId: string | null;
  name: string;
  category: string;
  estimated: string;
  url: string;
  note: string;
}
export interface Gift extends Choice {
  recipientId: string;
  recipient: string;
  occurrenceId: string | null;
  occasion: string | null;
  status: GiftStatus;
  category: string;
  estimatedX100: string | null;
  url: string;
  note: string;
  purchasedOn: string | null;
  givenOn: string | null;
}
export type ExpenseType = 'GIFT' | 'SHIPPING' | 'WRAPPING' | 'OTHER';
export const EXPENSE_NAMES: Record<ExpenseType, string> = {
  GIFT: 'Tiền quà',
  SHIPPING: 'Vận chuyển',
  WRAPPING: 'Gói quà',
  OTHER: 'Khác',
};
export interface ExpenseInput {
  occurrenceId?: string | null;
  amount: string;
  currency: string;
  date: string;
  type: ExpenseType;
  description: string;
  isCounted: boolean;
}
export interface Expense {
  occurrenceId: string | null;
  id: string;
  amountX100: string;
  currency: string;
  date: string;
  type: ExpenseType;
  description: string;
  counted: number;
}
export interface Duplicate {
  name: string;
  givenOn: string | null;
}

function toMinorUnits(text: string): string {
  const match = /^(\d{1,16})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) throw new Error('Số tiền cần có tối đa 16 chữ số nguyên và 2 chữ số thập phân.');
  return (match[1] + (match[2] ?? '').padEnd(2, '0')).replace(/^0+(?=\d)/, '');
}
export function displayAmount(minor: string): string {
  const value = minor.padStart(3, '0');
  const fraction = value.slice(-2);
  return value.slice(0, -2) + (fraction === '00' ? '' : ',' + fraction);
}
function validDate(value: string) {
  const date = new Date(value + 'T00:00:00Z');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new Error('Vui lòng nhập ngày hợp lệ theo dạng YYYY-MM-DD.');
  }
}
export function loadGiftBook(profile: LocalProfile) {
  return withActiveProfile(profile, async (db) => {
    const recipients = await db.getAllAsync<Choice>(
      'SELECT CAST(local_id AS TEXT) id, name FROM profile.recipients WHERE deleted_at IS NULL ORDER BY name,local_id',
    );
    const occasions =
      await db.getAllAsync<Occasion>(`SELECT CAST(o.local_id AS TEXT) id, CAST(m.recipient_id AS TEXT) recipientId,
      e.title || ' · ' || o.local_date name FROM profile.event_occurrences o
      JOIN profile.events e ON e.local_id=o.event_id JOIN profile.occurrence_recipients m ON m.occurrence_id=o.local_id
      WHERE e.deleted_at IS NULL AND o.deleted_at IS NULL ORDER BY o.local_date,o.local_id`);
    const gifts =
      await db.getAllAsync<Gift>(`SELECT CAST(g.local_id AS TEXT) id, CAST(g.recipient_id AS TEXT) recipientId,
      r.name recipient, CAST(g.occurrence_id AS TEXT) occurrenceId, e.title occasion, g.name, g.status,
      COALESCE(g.category,'') category, CAST(g.estimated_amount_x100 AS TEXT) estimatedX100,
      COALESCE(g.product_url,'') url, COALESCE(g.note,'') note, g.purchased_on purchasedOn, g.given_on givenOn
      FROM profile.gifts g JOIN profile.recipients r ON r.local_id=g.recipient_id
      LEFT JOIN profile.event_occurrences o ON o.local_id=g.occurrence_id LEFT JOIN profile.events e ON e.local_id=o.event_id
      WHERE g.deleted_at IS NULL ORDER BY g.created_at DESC,g.local_id DESC`);
    return { recipients, occasions, gifts };
  });
}
export function createGiftRecipient(profile: LocalProfile, operationId: string, name: string) {
  void profile;
  void operationId;
  void name;
  throw new Error('Hãy dùng form người nhận để nhập tên và ngày sinh đầy đủ.');
}

function ideaValues(idea: Idea) {
  if (!idea.name.trim() || idea.name.trim().length > 200 || idea.category.trim().length > 80) {
    throw new Error('Kiểm tra tên quà (1–200 ký tự) và danh mục (tối đa 80 ký tự).');
  }
  if (!idea.recipientId) throw new Error('Vui lòng chọn người nhận.');
  const url = idea.url.trim();
  if (url) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error('Liên kết sản phẩm không hợp lệ.');
    }
    if (!parsed.hostname || !['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Liên kết sản phẩm phải dùng HTTP hoặc HTTPS.');
    }
  }
  return [
    idea.name.trim(),
    idea.category.trim() || null,
    idea.estimated.trim() ? toMinorUnits(idea.estimated) : null,
    url || null,
    idea.note.trim() || null,
  ];
}
const VALID_TARGET = `EXISTS(SELECT 1 FROM profile.recipients WHERE local_id=? AND deleted_at IS NULL)
  AND (? IS NULL OR EXISTS(SELECT 1 FROM profile.occurrence_recipients m
  JOIN profile.event_occurrences o ON o.local_id=m.occurrence_id JOIN profile.events e ON e.local_id=o.event_id
  WHERE m.occurrence_id=? AND m.recipient_id=? AND o.deleted_at IS NULL AND e.deleted_at IS NULL))`;
export function createIdea(profile: LocalProfile, operationId: string, idea: Idea) {
  return guardedCreate({
    profile,
    operationId,
    kind: 'idea',
    statements: [
      {
        sql: `INSERT INTO profile.gifts(name,category,estimated_amount_x100,product_url,note,recipient_id,occurrence_id)
      SELECT ?,?,?,?,?,?,? WHERE ${VALID_TARGET}`,
        params: [
          ...ideaValues(idea),
          idea.recipientId,
          idea.occurrenceId,
          idea.recipientId,
          idea.occurrenceId,
          idea.occurrenceId,
          idea.recipientId,
        ],
      },
    ],
  });
}
async function currentGift(db: SQLiteDatabase, id: string) {
  const gift = await db.getFirstAsync<{
    status: GiftStatus;
    occurrenceId: string | null;
    recipientId: string;
  }>(
    `
    SELECT status,CAST(occurrence_id AS TEXT) occurrenceId,CAST(recipient_id AS TEXT) recipientId FROM profile.gifts WHERE local_id=? AND deleted_at IS NULL`,
    id,
  );
  if (!gift) throw new Error('Món quà đã bị xóa.');
  return gift;
}
export function editIdea(profile: LocalProfile, id: string, idea: Idea) {
  return withActiveProfile(profile, async (db) => {
    const gift = await currentGift(db, id);
    if (!profile.serverUserId && gift.status !== 'IDEA') throw new Error('Vui lòng đăng nhập.');
    // Keep recorded expenses attached to the same occasion as their gift.
    if (
      gift.occurrenceId !== idea.occurrenceId &&
      (await db.getFirstAsync(
        'SELECT 1 FROM profile.expenses WHERE gift_id=? AND deleted_at IS NULL',
        id,
      ))
    ) {
      throw new Error('Quà đã có khoản chi, vui lòng giữ nguyên dịp.');
    }
    const result = await db.runAsync(
      `UPDATE profile.gifts SET name=?,category=?,estimated_amount_x100=?,product_url=?,note=?,recipient_id=?,occurrence_id=? WHERE local_id=? AND ${VALID_TARGET}`,
      ...ideaValues(idea),
      idea.recipientId,
      idea.occurrenceId,
      id,
      idea.recipientId,
      idea.occurrenceId,
      idea.occurrenceId,
      idea.recipientId,
    );
    if (!result.changes) throw new Error('Người nhận hoặc dịp đã thay đổi.');
  });
}
export function archiveGift(profile: LocalProfile, id: string) {
  return withBudgetAlerts(profile, { giftId: id }, () =>
    withActiveProfile(profile, async (db) => {
      const gift = await currentGift(db, id);
      if (!profile.serverUserId && gift.status !== 'IDEA') throw new Error('Vui lòng đăng nhập.');
      await db.runAsync("UPDATE profile.gifts SET deleted_at=datetime('now') WHERE local_id=?", id);
    }),
  );
}
export function findDuplicateGifts(
  profile: LocalProfile,
  recipient: string,
  name: string,
  category: string,
  exclude: string | null = null,
) {
  requireAccount(profile);
  return withActiveProfile(profile, (db) =>
    db.getAllAsync<Duplicate>(
      `SELECT name,given_on givenOn FROM profile.gifts
    WHERE recipient_id=? AND name_normalized=lower(trim(?)) AND status='GIVEN' AND deleted_at IS NULL
    AND (?='' OR lower(trim(category))=lower(trim(?))) AND (? IS NULL OR local_id<>?)
    ORDER BY given_on DESC,local_id DESC`,
      recipient,
      name,
      category.trim(),
      category,
      exclude,
      exclude,
    ),
  );
}
function expenseValues(input: ExpenseInput) {
  validDate(input.date);
  const currency = input.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Mã tiền tệ cần có 3 chữ cái, ví dụ VND.');
  if (input.description.trim().length > 200) throw new Error('Mô tả tối đa 200 ký tự.');
  return [
    toMinorUnits(input.amount),
    currency,
    input.date,
    input.type,
    input.description.trim() || null,
    input.isCounted ? 1 : 0,
  ];
}
async function expenseOccurrence(
  db: SQLiteDatabase,
  gift: { recipientId: string; occurrenceId: string | null },
  selected?: string | null,
) {
  if (gift.occurrenceId) {
    if (selected && selected !== gift.occurrenceId) {
      throw new Error('Khoản chi phải cùng dịp với món quà.');
    }
    return gift.occurrenceId;
  }
  if (!selected) return null;
  const member = await db.getFirstAsync(
    `SELECT 1 FROM profile.occurrence_recipients m
    JOIN profile.event_occurrences o ON o.local_id=m.occurrence_id JOIN profile.events e ON e.local_id=o.event_id
    WHERE m.recipient_id=? AND m.occurrence_id=? AND o.deleted_at IS NULL AND e.deleted_at IS NULL`,
    gift.recipientId,
    selected,
  );
  if (!member) throw new Error('Dịp đã chọn không thuộc người nhận này.');
  return selected;
}
async function insertExpense(
  db: SQLiteDatabase,
  profileId: number,
  giftId: string,
  occurrence: string | null,
  key: string,
  input: ExpenseInput,
) {
  if (!key.trim()) throw new Error('Thiếu mã thao tác ghi chi.');
  const values = expenseValues(input);
  const payload = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    JSON.stringify([giftId, occurrence, ...values]),
  );
  const previous = await db.getFirstAsync<{ kind: string; profile_id: number; payload: string }>(
    'SELECT kind,profile_id,payload FROM operations WHERE operation_id=?',
    key,
  );
  if (previous) {
    if (
      previous.kind !== 'expense' ||
      previous.profile_id !== profileId ||
      previous.payload !== payload
    ) {
      throw new Error('Mã thao tác đã được dùng cho khoản chi khác.');
    }
    return;
  }
  await db.runAsync(
    'INSERT INTO profile.expenses(gift_id,occurrence_id,amount_x100,currency,occurred_at,expense_type,description,is_counted_in_actual_spend) VALUES(?,?,?,?,?,?,?,?)',
    giftId,
    occurrence,
    ...values,
  );
  await db.runAsync(
    "INSERT INTO operations(operation_id,kind,profile_id,state,charged,payload) VALUES(?,'expense',?,'confirmed',0,?)",
    key,
    profileId,
    payload,
  );
}
/**
 * Quà đã có tiền quà cùng tiền tệ thì số tiền mua là tổng: điều chỉnh khoản đầu tiên,
 * không ghi thêm khoản mới. Trả về false khi chưa có khoản nào để điều chỉnh.
 */
async function adjustGiftPrice(db: SQLiteDatabase, giftId: string, input: ExpenseInput) {
  const [amountX100, currency] = expenseValues(input);
  const paid = await db.getAllAsync<{ id: string; amountX100: string }>(
    `SELECT CAST(local_id AS TEXT) id, CAST(amount_x100 AS TEXT) amountX100 FROM profile.expenses
    WHERE gift_id=? AND expense_type='GIFT' AND currency=? AND deleted_at IS NULL ORDER BY local_id`,
    giftId,
    currency,
  );
  if (!paid.length) return false;
  const total = paid.reduce((sum, item) => sum + BigInt(item.amountX100), BigInt(0));
  const change = BigInt(amountX100 ?? 0) - total;
  if (change === BigInt(0)) return true;
  const first = BigInt(paid[0].amountX100) + change;
  if (first < BigInt(0)) {
    throw new Error('Quà có nhiều khoản chi. Hãy sửa từng khoản trong Chi tiết quà.');
  }
  await db.runAsync(
    'UPDATE profile.expenses SET amount_x100=? WHERE local_id=?',
    first.toString(),
    paid[0].id,
  );
  return true;
}
export function updateGiftStatus(
  profile: LocalProfile,
  id: string,
  next: GiftStatus,
  date: string,
  purchase?: { key: string; expense: ExpenseInput },
) {
  requireAccount(profile);
  return withBudgetAlerts(profile, { giftId: id, ...purchase?.expense }, () =>
    withActiveProfile(profile, async (db, profileId) => {
      const gift = await currentGift(db, id);
      if (gift.status === next) return;
      if (!NEXT_STATUS[gift.status].includes(next)) {
        throw new Error('Không thể chuyển trạng thái quà theo bước này.');
      }
      if (next === 'PURCHASED' || next === 'GIVEN') validDate(date);
      if (purchase) {
        if (next !== 'PURCHASED') throw new Error('Chỉ ghi tiền mua khi chuyển sang đã mua.');
        const occurrence = await expenseOccurrence(db, gift, purchase.expense.occurrenceId);
        const isAdjusted =
          purchase.expense.type === 'GIFT' && (await adjustGiftPrice(db, id, purchase.expense));
        if (!isAdjusted) {
          await insertExpense(db, profileId, id, occurrence, purchase.key, purchase.expense);
        }
      }
      await db.runAsync(
        `UPDATE profile.gifts SET status=?,
      purchased_on=CASE WHEN ?='PURCHASED' THEN ? ELSE purchased_on END,
      given_on=CASE WHEN ?='GIVEN' THEN ? ELSE given_on END WHERE local_id=?`,
        next,
        next,
        date,
        next,
        date,
        id,
      );
    }),
  );
}
export function saveExpense(
  profile: LocalProfile,
  giftId: string,
  key: string,
  input: ExpenseInput,
  expenseId?: string,
) {
  requireAccount(profile);
  return withBudgetAlerts(profile, { giftId, ...input }, () =>
    withActiveProfile(profile, async (db, profileId) => {
      const gift = await currentGift(db, giftId);
      const occurrence = await expenseOccurrence(db, gift, input.occurrenceId);
      if (!expenseId) return insertExpense(db, profileId, giftId, occurrence, key, input);
      const result = await db.runAsync(
        'UPDATE profile.expenses SET occurrence_id=?,amount_x100=?,currency=?,occurred_at=?,expense_type=?,description=?,is_counted_in_actual_spend=? WHERE local_id=? AND gift_id=? AND deleted_at IS NULL',
        occurrence,
        ...expenseValues(input),
        expenseId,
        giftId,
      );
      if (!result.changes) throw new Error('Khoản chi đã bị xóa.');
    }),
  );
}
export function archiveExpense(profile: LocalProfile, giftId: string, id: string) {
  requireAccount(profile);
  return withBudgetAlerts(profile, { giftId }, () =>
    withActiveProfile(profile, async (db) => {
      await currentGift(db, giftId);
      await db.runAsync(
        "UPDATE profile.expenses SET deleted_at=datetime('now') WHERE local_id=? AND gift_id=?",
        id,
        giftId,
      );
    }),
  );
}
export function loadExpenses(profile: LocalProfile, giftId: string) {
  requireAccount(profile);
  return withActiveProfile(profile, async (db) => {
    await currentGift(db, giftId);
    const expenses = await db.getAllAsync<Expense>(
      `SELECT CAST(local_id AS TEXT) id, CAST(occurrence_id AS TEXT) occurrenceId, CAST(amount_x100 AS TEXT) amountX100,
      currency,occurred_at date,expense_type type,COALESCE(description,'') description,is_counted_in_actual_spend counted
      FROM profile.expenses WHERE gift_id=? AND deleted_at IS NULL ORDER BY occurred_at DESC,local_id DESC`,
      giftId,
    );
    const totals = await db.getAllAsync<{ currency: string; amountX100: string }>(
      'SELECT currency,CAST(SUM(amount_x100) AS TEXT) amountX100 FROM profile.v_actual_expenses WHERE gift_id=? GROUP BY currency ORDER BY currency',
      giftId,
    );
    return { expenses, totals };
  });
}
