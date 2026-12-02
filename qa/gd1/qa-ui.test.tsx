import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Alert, StyleSheet } from "react-native";
import { colors } from "@/theme";
import { HomeScreen } from "@/features/events/components/HomeScreen";
import { useHome } from "@/features/events/hooks/useHome";
import Profile from "@/app/(app)/profile";
import { GivenGiftScreen } from "@/features/gifts/components/GivenGiftScreen";
import { useGift } from "@/features/gifts/hooks/useGift";
import { useGiftsStore } from "@/features/gifts/store/gifts.store";
import { useAuthStore } from "@/store/auth.store";
import { createGivenGift } from "@/features/gifts/api/gifts.api";
import { DatabaseSync as MockDB } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as mockJoin } from "node:path";
import { createHash as mockHash } from "node:crypto";
import {
  openGuestProfile,
  linkGuestProfile,
} from "@/services/storage/local-storage";
import { findDuplicateGifts } from "@/services/storage/gifts";
import { createRecipient } from "@/features/recipients/api/recipients.api";
import { saveBudget } from "@/services/storage/budget-write";
let mockDir;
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
jest.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "sha256" },
  digestStringAsync: async (a, s) => mockHash(a).update(s).digest("hex"),
}));

import { router } from "expo-router";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useFocusEffect: (effect) => require("react").useEffect(effect, [effect]),
  useLocalSearchParams: () => ({ recipientId: "1" }),
  Link: ({ children }) =>
    require("react").createElement(
      require("react-native").Text,
      null,
      children,
    ),
}));
jest.mock("@/store/auth.store", () => ({
  useAuthStore: Object.assign(jest.fn(), { getState: jest.fn() }),
}));
jest.mock("@/features/gifts/store/gifts.store", () => ({
  useGiftsStore: jest.fn(),
}));
jest.mock("@/features/gifts/hooks/useGift", () => ({ useGift: jest.fn() }));
jest.mock("@/features/gifts/hooks/useGiftFormOptions", () => ({
  useGiftFormOptions: () => ({
    recipients: [{ id: "1", name: "An" }],
    occurrences: [],
  }),
}));
jest.mock("@/features/events/hooks/useHome", () => ({ useHome: jest.fn() }));
jest.mock("@/components/ui/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/ui/BottomSheet", () => ({ BottomSheet: () => null }));
const view = (element) =>
  render(
    <SafeAreaInsetsContext.Provider
      value={{ top: 0, left: 0, bottom: 0, right: 0 }}
    >
      {element}
    </SafeAreaInsetsContext.Provider>,
  );
const data = {
  today: "2026-12-01",
  hasEvents: true,
  next: {
    id: "1",
    eventId: "1",
    status: "PLANNED",
    timezone: "Asia/Ho_Chi_Minh",
    primaryRecipientName: "An",
    title: "Sinh nhật",
    date: "2026-12-20",
    recipientNames: ["An"],
    eventType: "BIRTHDAY",
    openTaskCount: 0,
    doneTaskCount: 0,
  },
  tasks: [],
  upcoming: [],
};
function home(d) {
  useHome.mockReturnValue({
    state: { status: "ready", data: d },
    reload: jest.fn(),
  });
}
function login(
  guest = false,
  profile = { dbName: "test", serverUserId: guest ? null : "101" },
) {
  const state = {
    profile,
    status: guest ? "guest" : "authenticated",
    updateSessionUser: jest.fn(),
    user: guest
      ? null
      : {
          id: "101",
          email: "qa@example.test",
          displayName: "QA",
          planType: "FREE",
          canDeleteWithPassword: true,
        },
    logout: jest.fn(),
  };
  useAuthStore.mockImplementation((select) => select(state));
  useAuthStore.getState.mockReturnValue(state);
}
beforeEach(() => {
  mockDir = mkdtempSync(mockJoin(tmpdir(), "gd1-ui-"));
  login();
  jest.clearAllMocks();
});
afterEach(() => {
  jest.restoreAllMocks();
  rmSync(mockDir, { recursive: true, force: true });
});
const recipient = {
  name: "An",
  relationship: "FAMILY",
  ageGroup: null,
  birthDay: "20",
  birthMonth: "12",
  birthYear: "2000",
  likes: [],
  avoids: [],
  occupations: [],
  notes: "",
};
async function budgetFixture(amount, spent) {
  const guest = await openGuestProfile();
  await createRecipient(guest, recipient, "recipient");
  const profile = await linkGuestProfile("101", guest);
  await createGivenGift(
    profile,
    {
      recipientId: "1",
      occurrenceId: null,
      name: "Sách",
      givenOn: "2026-12-01",
      amountVnd: spent,
      extraVnd: null,
      note: null,
      reaction: null,
    },
    "spend",
  );
  login(false, profile);
  if (amount !== null) {
    await saveBudget({
      profile,
      scope: { type: "ANNUAL", scopeYear: 2026 },
      amountX100: String(amount * 100),
      currency: "VND",
      alertThresholdPercent: 80,
    });
  }
}
test("#16 Home renders a warning at 400000/500000 VND", async () => {
  await budgetFixture(500000, 400000);
  home(data);
  await view(<HomeScreen />);
  expect(await screen.findByText("80%")).toBeTruthy();
  const gauge = screen.getByLabelText("Đã chi 80% ngân sách năm");
  expect(
    StyleSheet.flatten(gauge.children[0].props.style).backgroundColor,
  ).toBe(colors.danger);
});
test("#16 Home still shows annual spend without any upcoming event", async () => {
  await budgetFixture(null, 300000);
  home({ ...data, hasEvents: false, next: null });
  await view(<HomeScreen />);
  expect(await screen.findByText(/300\.000đ/)).toBeTruthy();
});
test("#10/#16 guest is invited to sign in to see the budget", async () => {
  login(true);
  home(data);
  await view(<HomeScreen />);
  expect({
    showsBudget: !!screen.queryByText("Ngân sách năm 2026"),
    invitesLogin: !!screen.queryByText(/Đăng nhập/i),
  }).toEqual({ showsBudget: false, invitesLogin: true });
});
test("#13 email profile offers export and deletion", async () => {
  login(false, await linkGuestProfile("101", await openGuestProfile()));
  await view(<Profile />);
  expect(screen.getByText("Đăng xuất")).toBeTruthy();
  expect({
    export: !!screen.queryByText(/xuất.*(json|dữ liệu)/i),
    remove: !!screen.queryByText(/x[oó]a tài khoản/i),
  }).toEqual({ export: true, remove: true });
});
test("#14 Given form waits for duplicate confirmation for the same name and recipient", async () => {
  const guest = await openGuestProfile();
  await createRecipient(guest, recipient, "recipient");
  const profile = await linkGuestProfile("101", guest);
  await createGivenGift(
    profile,
    {
      recipientId: "1",
      occurrenceId: null,
      name: "Sách",
      givenOn: "2026-12-01",
      amountVnd: 100000,
      extraVnd: null,
      note: null,
      reaction: null,
    },
    "first",
  );
  expect(await findDuplicateGifts(profile, "1", "Sách", "")).toHaveLength(1);
  useAuthStore.mockImplementation((selector) =>
    selector({ profile, user: { id: "101" } }),
  );
  useGift.mockReturnValue({ gift: null, isLoading: false });
  useGiftsStore.mockImplementation((selector) =>
    selector({ transition: jest.fn() }),
  );
  const duplicateAlert = jest
    .spyOn(Alert, "alert")
    .mockImplementation(() => {});
  await view(<GivenGiftScreen />);
  await fireEvent.changeText(screen.getByPlaceholderText(/Bộ ấm trà/), "Sách");
  await fireEvent.press(
    screen.getByRole("button", { name: "Lưu – đánh dấu đã tặng" }),
  );
  await waitFor(() =>
    expect(duplicateAlert).toHaveBeenCalledWith(
      "Đã từng tặng món này",
      "Sách · 2026-12-01",
      expect.arrayContaining([
        expect.objectContaining({ text: "Hủy" }),
        expect.objectContaining({ text: "Tiếp tục" }),
      ]),
      expect.any(Object),
    ),
  );
  const reopened = new MockDB(mockJoin(mockDir, profile.dbName));
  const records = reopened
    .prepare(
      "SELECT count(*) AS n FROM gifts WHERE name='Sách' AND status='GIVEN'",
    )
    .get().n;
  reopened.close();
  expect({ givenToAn: records, left: router.back.mock.calls.length }).toEqual({
    givenToAn: 1,
    left: 0,
  });
});
