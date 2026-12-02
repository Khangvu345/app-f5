/** @jest-environment node */
import { DatabaseSync as MockDB } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as mockJoin } from "node:path";
import { createHash as mockHash } from "node:crypto";
import { validateForm } from "@/features/recipients/utils/recipientForm";
import {
  createRecipient,
  getRecipientDetail,
} from "@/features/recipients/api/recipients.api";
import {
  createEvent,
  listOccurrencesBetween,
} from "@/features/events/api/events.api";
import {
  saveReminderRules,
  refreshEventReminders,
  snoozeNextReminder,
} from "@/features/notifications/api/reminders.api";
import {
  createIdea,
  transitionGift,
  getGift,
  createGivenGift,
} from "@/features/gifts/api/gifts.api";
import { getBudgetSummary } from "@/services/storage/budget-read";
import { saveBudget } from "@/services/storage/budget-write";
import { getAnnualBudget } from "@/features/budget/api/budget.api";
import {
  openGuestProfile,
  linkGuestProfile,
  getTrialUsage,
  reconcileReminders,
} from "@/services/storage/local-storage";
import { useAuthStore } from "@/store/auth.store";
import { apiClient } from "@/services/api/client";
import { authApi } from "@/services/api/auth.api";
import { sessionStorage } from "@/services/storage/session-storage";

let mockDir: string;
let mockVault: Map<string, string>;
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (k) => mockVault.get(k) ?? null,
  setItemAsync: async (k, v) => mockVault.set(k, v),
  deleteItemAsync: async (k) => mockVault.delete(k),
}));
jest.mock("expo-sqlite", () => ({
  get defaultDatabaseDirectory() {
    return mockDir;
  },
  openDatabaseAsync: async (name: string) => {
    const d = new MockDB(mockJoin(mockDir, name));
    return {
      execAsync: async (s) => d.exec(s),
      runAsync: async (s, ...p) => {
        const q = d.prepare(s);
        q.setReadBigInts(true);
        const r = q.run(...p.flat());
        return {
          changes: Number(r.changes),
          lastInsertRowId: Number(r.lastInsertRowid),
        };
      },
      getFirstAsync: async (s, ...p) => d.prepare(s).get(...p.flat()) ?? null,
      getAllAsync: async (s, ...p) => d.prepare(s).all(...p.flat()),
      closeAsync: async () => d.close(),
    };
  },
}));
jest.mock("@/features/events/utils/dates", () => {
  const actual = jest.requireActual("@/features/events/utils/dates");
  return {
    ...actual,
    todayVn: (d = new Date("2026-12-01T02:00:00Z")) => actual.todayVn(d),
  };
});
jest.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "sha256" },
  digestStringAsync: async (a, s) => mockHash(a).update(s).digest("hex"),
}));
jest.mock("react-native", () => ({ Platform: { OS: "android" } }));
jest.mock("expo", () => ({ isRunningInExpoGo: () => false }));
jest.mock("expo-notifications", () => ({ AndroidImportance: { DEFAULT: 3 } }));
jest.mock("@/features/notifications/store/notification-prefs.store", () => ({
  useNotificationPrefsStore: { getState: () => ({ isPrivate: true }) },
}));
beforeEach(() => {
  mockDir = mkdtempSync(mockJoin(tmpdir(), "gd1-qa-"));
  mockVault = new Map();
});
afterEach(() => rmSync(mockDir, { force: true, recursive: true }));
const recipient = {
  name: "An",
  relationship: "FAMILY",
  ageGroup: null,
  birthDay: "20",
  birthMonth: "12",
  birthYear: "2000",
  likes: ["Sách"],
  avoids: [],
  occupations: [],
  notes: "",
};
const event = {
  title: "Sinh nhật An",
  eventType: "BIRTHDAY",
  recipientIds: ["1"],
  primaryRecipientId: "1",
  calendarType: "SOLAR",
  day: 20,
  month: 12,
  year: 2026,
  isLeapMonth: false,
  isRecurring: false,
  leapDayPolicy: null,
  endDate: null,
  defaultBudget: null,
  notes: "",
};
const idea = {
  name: "Sách",
  recipientId: "1",
  occurrenceId: null,
  category: null,
  estimatedVnd: 600000,
  productUrl: null,
  note: null,
};
const now = new Date("2026-12-01T02:00:00Z");
const rule = { daysBefore: 1, reminderTime: "09:00", isEnabled: true };

// Tests assert the issue criteria so a product discrepancy remains red.
test("#11 missing birth year leaves both recipients and quota at zero", async () => {
  const p = await openGuestProfile();
  const form = { ...recipient, birthYear: "" };
  expect(validateForm(form).birth).toBeTruthy();
  await expect(createRecipient(p, form, "birth-qa")).rejects.toThrow();
  const db = new MockDB(mockJoin(mockDir, p.dbName));
  const count = db.prepare("SELECT count(*) AS n FROM recipients").get().n;
  db.close();
  expect({ records: count, quota: (await getTrialUsage()).recipient }).toEqual({
    records: 0,
    quota: 0,
  });
});
test("#11 valid date and no relationship can be saved", async () => {
  const p = await openGuestProfile();
  await expect(
    createRecipient(p, { ...recipient, relationship: null }, "relationship-qa"),
  ).resolves.toBe("created");
});
test("#14 collection action IDEA to GIVEN must leave idea and expenses intact", async () => {
  const g = await openGuestProfile();
  await createRecipient(g, recipient, "r");
  const p = await linkGuestProfile("101", g);
  await createIdea(p, idea, "book");
  await transitionGift(p, "1", {
    to: "GIVEN",
    date: "2026-12-01",
    amountVnd: 400000,
  }).catch(() => {});
  const db = new MockDB(mockJoin(mockDir, p.dbName));
  const expenses = db.prepare("SELECT count(*) AS n FROM expenses").get().n;
  db.close();
  const gift = await getGift(p, "1");
  expect({
    status: gift.status,
    purchased: gift.purchasedOn,
    expenses,
  }).toEqual({
    status: "IDEA",
    purchased: null,
    expenses: 0,
  });
});
test("#15 snooze interrupted after OS accepts, reopen and reconcile should leave one active schedule", async () => {
  const p = await openGuestProfile();
  await createRecipient(p, recipient, "r");
  const e = await createEvent(p, event, "e");
  const active = new Map();
  let interrupt = false;
  const scheduler = {
    ensureScheduled: async (id, req) => {
      active.set(id, req.fireAt);
      if (interrupt) {
        interrupt = false;
        throw Error("interrupted after accepting snooze");
      }
      return true;
    },
    cancelScheduled: async (id) => {
      active.delete(id);
      return true;
    },
  };
  await saveReminderRules(p, e.eventId, [rule], { now, scheduler });
  expect(active.size).toBe(1);
  interrupt = true;
  await expect(
    snoozeNextReminder(p, e.eventId, "hour", { now, scheduler }),
  ).rejects.toThrow("interrupted");
  const reopened = await openGuestProfile();
  await reconcileReminders(scheduler);
  await refreshEventReminders(reopened, e.eventId, { now, scheduler });
  const db = new MockDB(mockJoin(mockDir, reopened.dbName));
  const scheduled = db
    .prepare(
      "SELECT count(*) AS n FROM notification_schedules WHERE status='SCHEDULED'",
    )
    .get().n;
  db.close();
  expect({
    registeredOS: active.size,
    registeredDB: scheduled,
    quota: (await getTrialUsage()).reminder,
  }).toEqual({ registeredOS: 1, registeredDB: 1, quota: 1 });
});

if (process.env.GD1_API_BASE)
  test("#10/#12/#14/#15/#16 mobile services, HTTP email session, SQLite and budget in one journey", async () => {
    const requests: string[] = [];
    apiClient.defaults.baseURL = process.env.GD1_API_BASE;
    apiClient.defaults.timeout = 10000;
    apiClient.defaults.adapter = "http";
    apiClient.defaults.proxy = false;
    const trace = apiClient.interceptors.request.use((c) => {
      requests.push(`${c.method} ${c.url}`);
      return c;
    });
    try {
      await useAuthStore.getState().hydrate();
      const g = useAuthStore.getState().profile!;
      await createRecipient(g, recipient, "r-a");
      await createRecipient(g, { ...recipient, name: "Bình" }, "r-b");
      const e = await createEvent(
        g,
        { ...event, recipientIds: ["1", "2"] },
        "shared-event",
      );
      const [o] = await listOccurrencesBetween(g, "2026-12-20", "2026-12-20");
      expect(o.recipientNames.sort()).toEqual(["An", "Bình"]);
      const os = new Set();
      const scheduler = {
        ensureScheduled: async (id) => {
          os.add(id);
          return true;
        },
        cancelScheduled: async (id) => {
          os.delete(id);
          return true;
        },
      };
      await saveReminderRules(g, e.eventId, [rule], { now, scheduler });
      await createIdea(g, { ...idea, occurrenceId: o.id }, "book-a");
      expect(requests).toEqual([]);
      const email = "gd1-" + Date.now() + "@example.test";
      const password = "Local-fixture-123";
      await expect(
        useAuthStore.getState().login({ email, password }),
      ).rejects.toThrow();
      expect(useAuthStore.getState().profile?.dbName).toBe(g.dbName);
      await useAuthStore
        .getState()
        .register({ displayName: "QA", email, password });
      const s = useAuthStore.getState();
      expect(s.status).toBe("authenticated");
      const p = s.profile!;
      expect(typeof s.user?.id).toBe("string");
      expect(BigInt(s.user!.id) > 9007199254740991n).toBe(true);
      expect(p.serverUserId).toBe(s.user!.id);
      expect((await getRecipientDetail(p, "1"))?.name).toBe("An");
      expect(os.size).toBe(1);
      const scope = { type: "EVENT", occurrenceId: o.id };
      await saveBudget({
        profile: p,
        scope,
        amountX100: "50000000",
        currency: "VND",
      });
      const summary = () =>
        getBudgetSummary({ profile: p, scope, currency: "VND" });
      expect((await summary()).actualSpendX100).toBe("0");
      await transitionGift(p, "1", { to: "SELECTED", date: "2026-12-01" });
      await transitionGift(p, "1", {
        to: "PURCHASED",
        date: "2026-12-01",
        amountVnd: 399999,
      });
      expect((await summary()).alert).toBe(false);
      await createGivenGift(
        p,
        {
          recipientId: "2",
          occurrenceId: o.id,
          name: "Thiệp",
          givenOn: "2026-12-01",
          amountVnd: 1,
          extraVnd: null,
          reaction: null,
          note: null,
        },
        "card",
      );
      expect(await summary()).toMatchObject({
        actualSpendX100: "40000000",
        percent: 80,
        alert: true,
      });
      expect((await getAnnualBudget(p, 2026)).spent).toBe(400000);
      const beforeRefresh = (await sessionStorage.get())!;
      expect(beforeRefresh.user.id).toBe(s.user!.id);
      expect(typeof beforeRefresh.refreshToken).toBe("string");
      await sessionStorage.set({ ...beforeRefresh, expiresAt: Date.now() - 1 });
      await useAuthStore.getState().hydrate();
      const refreshed = (await sessionStorage.get())!;
      expect(refreshed.user.id).toBe(s.user!.id);
      expect(refreshed.refreshToken).not.toBe(beforeRefresh.refreshToken);
      await expect(
        authApi.refresh(beforeRefresh.refreshToken!),
      ).rejects.toMatchObject({
        status: 401,
      });
      const transport = apiClient.defaults.adapter;
      apiClient.defaults.adapter = async () => {
        throw Error("offline");
      };
      await useAuthStore.getState().hydrate();
      expect(useAuthStore.getState().status).toBe("authenticated");
      expect(
        (await getGift(useAuthStore.getState().profile!, "1"))?.status,
      ).toBe("PURCHASED");
      apiClient.defaults.adapter = transport;
      const stored = await sessionStorage.get();
      console.log(
        "ACCOUNT_ID",
        s.user!.id,
        "STORED_FIELDS",
        Object.keys(stored!).sort(),
        "HTTP_PATHS",
        requests,
      );
      await useAuthStore.getState().logout();
      await expect(sessionStorage.get()).resolves.toBeNull();
      await expect(
        authApi.refresh(refreshed.refreshToken!),
      ).rejects.toMatchObject({
        status: 401,
      });
      expect((await getTrialUsage()).recipient).toBe(2);
      await useAuthStore.getState().login({ email, password });
      expect(useAuthStore.getState().profile?.dbName).toBe(p.dbName);
      expect((await getGift(p, "1"))?.status).toBe("PURCHASED");
      const db = new MockDB(mockJoin(mockDir, p.dbName));
      expect(db.prepare("pragma foreign_key_check").all()).toEqual([]);
      db.close();
      expect(requests).toEqual([
        "post /auth/login",
        "post /auth/register",
        "post /auth/refresh",
        "get /users/me",
        "post /auth/refresh",
        "get /users/me",
        "post /auth/logout",
        "post /auth/refresh",
        "post /auth/login",
      ]);
    } finally {
      apiClient.defaults.adapter = "http";
      apiClient.interceptors.request.eject(trace);
      await useAuthStore.getState().logout();
    }
  }, 60000);

test("#12 annual leap and lunar calendar dates, quota and fourth event", async () => {
  const p = await openGuestProfile();
  await createRecipient(p, recipient, "r");
  const names = ["FEB28", "MAR01", "TET"];
  for (const name of names) {
    const fields =
      name === "TET"
        ? { calendarType: "LUNAR", month: 1, day: 1, year: null }
        : { month: 2, day: 29, year: 2024, leapDayPolicy: name };
    expect(
      (
        await createEvent(
          p,
          { ...event, ...fields, title: name, isRecurring: true },
          name,
        )
      ).status,
    ).toBe("created");
  }
  const rows = await listOccurrencesBetween(p, "2026-02-01", "2026-03-01");
  expect(rows.map(({ title, date }) => [title, date])).toEqual([
    ["TET", "2026-02-17"],
    ["FEB28", "2026-02-28"],
    ["MAR01", "2026-03-01"],
  ]);
  expect((await createEvent(p, event, "fourth")).status).toBe("limit-reached");
  expect((await getTrialUsage()).event).toBe(3);
});
test("#12 recurring birthday appears when user navigates to February 2028", async () => {
  const p = await openGuestProfile();
  await createRecipient(p, recipient, "r");
  await createEvent(
    p,
    {
      ...event,
      month: 2,
      day: 29,
      year: 2024,
      isRecurring: true,
      leapDayPolicy: "FEB28",
    },
    "leap",
  );
  const {
    ensureOccurrences,
    listOccurrencesInMonth,
  } = require("@/features/events/api/events.api");
  await ensureOccurrences(p, "2026-12-01");
  expect(
    (await listOccurrencesInMonth(p, 2028, 2)).map((o) => o.date),
  ).toContain("2028-02-29");
});
test("#15 same-device reminder rules: denied, allowed, two plus one, fourth rejected, change time", async () => {
  const p = await openGuestProfile();
  await createRecipient(p, recipient, "r");
  const a = await createEvent(p, event, "a");
  const b = await createEvent(p, { ...event, day: 25 }, "b");
  const active = new Set();
  let granted = false;
  const scheduler = {
    ensureScheduled: async (id) => {
      if (granted) active.add(id);
      return granted;
    },
    cancelScheduled: async (id) => {
      active.delete(id);
      return true;
    },
  };
  const save = (id, days, time = "09:00") =>
    saveReminderRules(
      p,
      id,
      days.map((daysBefore) => ({ ...rule, daysBefore, reminderTime: time })),
      { scheduler, now },
    );
  expect((await save(a.eventId, [1])).outcome).toBe("permission-denied");
  expect((await getTrialUsage()).reminder).toBe(0);
  granted = true;
  expect((await save(a.eventId, [1, 7])).outcome).toBe("saved");
  expect((await save(b.eventId, [1])).outcome).toBe("saved");
  expect((await save(b.eventId, [1, 7])).outcome).toBe("limit-reached");
  expect((await save(a.eventId, [1, 7], "10:00")).outcome).toBe("saved");
  expect(active.size).toBe(3);
  expect((await getTrialUsage()).reminder).toBe(3);
});

test("#11 old partial birthday and large ID survive editing, anchor deletion is blocked and FK remains empty", async () => {
  const {
    updateRecipient,
    deleteRecipient,
    listRecipientItems,
  } = require("@/features/recipients/api/recipients.api");
  const p = await openGuestProfile();
  const id = "9007199254740993";
  let db = new MockDB(mockJoin(mockDir, p.dbName));
  db.prepare(
    "INSERT INTO recipients(local_id,name,relationship,birth_day,birth_month) VALUES(?, 'An','FAMILY',20,12)",
  ).run(id);
  db.close();
  const draft = { ...event, recipientIds: [id], primaryRecipientId: id };
  const e = await createEvent(p, draft, "event-with-anchor");
  expect(await getRecipientDetail(p, id)).toMatchObject({
    birthDay: 20,
    birthMonth: 12,
    birthYear: null,
    id,
  });
  await updateRecipient(p, id, {
    ...recipient,
    name: "An mới",
    likes: ["Sách", "Nhạc"],
  });
  const reopened = await openGuestProfile();
  expect(await getRecipientDetail(reopened, id)).toMatchObject({
    id,
    name: "An mới",
    birthYear: 2000,
    likes: ["Sách", "Nhạc"],
  });
  expect((await listRecipientItems(reopened)).map((i) => i.id)).toContain(id);
  await expect(deleteRecipient(reopened, id)).rejects.toThrow();
  db = new MockDB(mockJoin(mockDir, p.dbName));
  expect(
    db
      .prepare(
        "SELECT CAST(anchor_recipient_id AS TEXT) AS id FROM events WHERE local_id=?",
      )
      .get(e.eventId).id,
  ).toBe(id);
  expect(db.prepare("pragma foreign_key_check").all()).toEqual([]);
  db.close();
});
if (process.env.GD1_API_BASE)
  test("#10 real HTTP with two accounts on one installation and a new installation", async () => {
    apiClient.defaults.baseURL = process.env.GD1_API_BASE;
    apiClient.defaults.adapter = "http";
    apiClient.defaults.proxy = false;
    const state = () => useAuthStore.getState();
    const password = "Local-fixture-123";
    const a = { email: "gd1-a-" + Date.now() + "@example.test", password },
      b = { email: "gd1-b-" + Date.now() + "@example.test", password };
    const oldInstallation = mockDir;
    try {
      await state().hydrate();
      await createRecipient(state().profile!, recipient, "a-only");
      await state().register({ ...a, displayName: "QA A" });
      const aid = state().user!.id;
      await state().logout();
      await state().register({ ...b, displayName: "QA B" });
      expect(await getRecipientDetail(state().profile!, "1")).toBeNull();
      await state().logout();
      await state().login(a);
      expect((await getRecipientDetail(state().profile!, "1"))?.name).toBe(
        "An",
      );
      await state().logout();
      mockDir = mkdtempSync(mockJoin(tmpdir(), "gd1-new-installation-"));
      mockVault = new Map();
      await state().hydrate();
      await state().login(a);
      expect(state().user).toMatchObject({ id: aid, planType: "FREE" });
      expect(await getRecipientDetail(state().profile!, "1")).toBeNull();
      expect((await getTrialUsage()).recipient).toBe(0);
    } finally {
      await state().logout();
      if (mockDir !== oldInstallation)
        rmSync(oldInstallation, { recursive: true, force: true });
    }
  });
