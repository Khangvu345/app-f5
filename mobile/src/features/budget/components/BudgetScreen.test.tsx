import { fireEvent, render, screen } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import BudgetScreen from '@/app/(app)/budget';
import { getBudgetSummary } from '@/services/storage/budget-read';
import { saveBudget } from '@/services/storage/budget-write';
import type { BudgetScope, BudgetSummary } from '@/types/budget';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: jest.fn(),
  useFocusEffect(effect: () => void | (() => void)) {
    jest.requireActual('react').useEffect(effect, [effect]);
  },
}));
jest.mock('@/components/ui/Icon', () => ({ Icon: jest.fn() }));
jest.mock('@/services/storage/budget-read', () => ({ getBudgetSummary: jest.fn() }));
jest.mock('@/services/storage/budget-write', () => ({ saveBudget: jest.fn() }));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (select: (state: typeof mockAuthState) => unknown) => select(mockAuthState),
}));

const profile = { dbName: 'account.db', serverUserId: '9007199254740994' };
const mockAuthState = { status: 'authenticated', profile };
const occurrenceId = '9007199254740993';
const eventScope: BudgetScope = { type: 'EVENT', occurrenceId };
const yearScope: BudgetScope = { type: 'ANNUAL', scopeYear: new Date().getFullYear() };

function summary(scope: BudgetScope, updates: Partial<BudgetSummary> = {}): BudgetSummary {
  return {
    scope,
    currency: 'VND',
    budgetAmountX100: null,
    actualSpendX100: '0',
    alertThresholdPercent: null,
    percent: null,
    alert: null,
    ...updates,
  };
}

function renderBudget() {
  return render(
    <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
      <BudgetScreen />
    </SafeAreaInsetsContext.Provider>,
  );
}

beforeEach(() => {
  jest.resetAllMocks();
  mockAuthState.status = 'authenticated';
  jest.mocked(useLocalSearchParams).mockReturnValue({});
});

test('tạo ngân sách năm từ đường dẫn không có ID lần diễn ra', async () => {
  jest.mocked(getBudgetSummary).mockResolvedValue(summary(yearScope));
  await renderBudget();

  await fireEvent.press(await screen.findByRole('button', { name: 'Tạo ngân sách' }));
  await fireEvent.changeText(screen.getByLabelText('Ngân sách (VNĐ)'), '500.000');
  await fireEvent.press(screen.getByRole('button', { name: 'Tạo ngân sách' }));

  expect(saveBudget).toHaveBeenCalledWith({
    profile,
    scope: yearScope,
    currency: 'VND',
    amountX100: '50000000',
    alertThresholdPercent: 80,
  });
});

test('chỉnh ngưỡng theo lần diễn ra giữ nguyên ID 64 bit và số tiền đã lưu', async () => {
  jest.mocked(useLocalSearchParams).mockReturnValue({ occurrence: occurrenceId });
  const original = summary(eventScope, {
    budgetAmountX100: '50000029',
    actualSpendX100: '40000000',
    alertThresholdPercent: 80,
    percent: 79.9,
    alert: false,
  });
  jest
    .mocked(getBudgetSummary)
    .mockResolvedValueOnce(original)
    .mockResolvedValue({ ...original, alertThresholdPercent: 75, alert: true });
  await renderBudget();

  expect(await screen.findByText('Ngân sách lần diễn ra')).toBeOnTheScreen();
  await fireEvent.press(await screen.findByRole('button', { name: 'Chỉnh sửa ngân sách' }));
  expect(screen.getByLabelText('Ngân sách (VNĐ)')).toHaveDisplayValue('500000,29');
  await fireEvent.changeText(screen.getByLabelText('Ngưỡng cảnh báo (%)'), '75');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu thay đổi' }));

  expect(saveBudget).toHaveBeenCalledWith({
    profile,
    scope: eventScope,
    currency: 'VND',
    amountX100: '50000029',
    alertThresholdPercent: 75,
  });
  expect(getBudgetSummary).toHaveBeenCalledTimes(2);
  expect(getBudgetSummary).toHaveBeenLastCalledWith({
    profile,
    scope: eventScope,
    currency: 'VND',
  });
  expect(await screen.findByText('Đã đạt ngưỡng cảnh báo')).toBeOnTheScreen();
});

test('Khách mở đường dẫn ngân sách của lần diễn ra được mời đăng nhập', async () => {
  mockAuthState.status = 'guest';
  jest.mocked(useLocalSearchParams).mockReturnValue({ occurrence: occurrenceId });
  await renderBudget();

  expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeOnTheScreen();
  expect(getBudgetSummary).not.toHaveBeenCalled();
  expect(saveBudget).not.toHaveBeenCalled();
});
