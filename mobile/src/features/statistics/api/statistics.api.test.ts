import { listOccurrencesBetween } from '@/features/events/api/events.api';
import { getBudgetSummary } from '@/services/storage/budget-read';
import { queryAll } from '@/services/storage/local-db';

import { getStatistics } from './statistics.api';

jest.mock('@/features/events/api/events.api', () => ({
  listOccurrencesBetween: jest.fn(),
}));

jest.mock('@/services/storage/budget-read', () => ({
  getBudgetSummary: jest.fn(),
}));

jest.mock('@/services/storage/local-db', () => ({
  queryAll: jest.fn(),
}));

const profile = {
  dbName: 'giftmate-profile-1.db',
  serverUserId: null,
};

function createOccurrence(
  id: string,
  date: string,
  status: string,
  openTaskCount: number,
  doneTaskCount: number,
) {
  return {
    id,
    eventId: 'event-1',
    title: `Sự kiện ${id}`,
    eventType: 'OTHER',
    date,
    status,
    timezone: 'Asia/Ho_Chi_Minh',
    recipientNames: [],
    primaryRecipientName: '',
    openTaskCount,
    doneTaskCount,
  };
}

function setupMocks(occurrences: unknown[] = []) {
  jest.mocked(getBudgetSummary).mockResolvedValue({
    budgetAmountX100: '50000000',
    actualSpendX100: '20000000',
    percent: 40,
    alert: false,
  } as never);

  jest
    .mocked(queryAll)
    .mockResolvedValueOnce([] as never)
    .mockResolvedValueOnce([] as never)
    .mockResolvedValueOnce([{ amountX100: '0' }] as never);

  jest.mocked(listOccurrencesBetween).mockResolvedValue(occurrences as never);
}

beforeEach(() => {
  jest.resetAllMocks();
});

test('chỉ lấy sự kiện từ ngày hiện tại đến hết ngày 31/12', async () => {
  setupMocks();

  await getStatistics(profile, 2026, '2026-12-20');

  expect(listOccurrencesBetween).toHaveBeenCalledWith(profile, '2026-12-20', '2026-12-31');
});

test('vẫn lấy sự kiện nếu ngày hiện tại là 31/12', async () => {
  setupMocks();

  await getStatistics(profile, 2026, '2026-12-31');

  expect(listOccurrencesBetween).toHaveBeenCalledWith(profile, '2026-12-31', '2026-12-31');
});

test('không truy vấn sự kiện của năm cũ khi ngày hiện tại đã sang năm mới', async () => {
  setupMocks();

  await getStatistics(profile, 2026, '2027-01-01');

  expect(listOccurrencesBetween).not.toHaveBeenCalled();
});

test('giữ sự kiện chưa có checklist nếu trạng thái chưa hoàn thành', async () => {
  const occurrences = [createOccurrence('1', '2026-12-25', 'PLANNED', 0, 0)];

  setupMocks(occurrences);

  const result = await getStatistics(profile, 2026, '2026-12-20');

  expect(result.unpreparedEvents.map((item) => item.id)).toEqual(['1']);
});

test('giữ sự kiện còn công việc chưa hoàn thành trong checklist', async () => {
  const occurrences = [createOccurrence('1', '2026-12-25', 'PREPARING', 2, 1)];

  setupMocks(occurrences);

  const result = await getStatistics(profile, 2026, '2026-12-20');

  expect(result.unpreparedEvents.map((item) => item.id)).toEqual(['1']);
});

test('loại sự kiện đã hoàn thành toàn bộ checklist dù trạng thái vẫn là PREPARING', async () => {
  const occurrences = [createOccurrence('1', '2026-12-25', 'PREPARING', 0, 3)];

  setupMocks(occurrences);

  const result = await getStatistics(profile, 2026, '2026-12-20');

  expect(result.unpreparedEvents).toHaveLength(0);
});

test('loại sự kiện đã hoàn thành hoặc bị hủy', async () => {
  const occurrences = [
    createOccurrence('1', '2026-12-25', 'COMPLETED', 0, 2),
    createOccurrence('2', '2026-12-26', 'CANCELLED', 1, 0),
    createOccurrence('3', '2026-12-27', 'SKIPPED', 0, 0),
  ];

  setupMocks(occurrences);

  const result = await getStatistics(profile, 2026, '2026-12-20');

  expect(result.unpreparedEvents).toHaveLength(0);
});

test('trả về ngân sách và phần trăm sử dụng từ tổng hợp ngân sách', async () => {
  setupMocks();

  const result = await getStatistics(profile, 2026, '2026-12-20');

  expect(result.budgetAmountX100).toBe('50000000');
  expect(result.actualSpendX100).toBe('20000000');
  expect(result.percent).toBe(40);
});
