import { queryFirst, withProfileDb } from '@/services/storage/local-db';

import { refreshEventReminders } from '../../notifications/api/reminders.api';

import { addTask, setTaskDone } from './event-detail.api';

jest.mock('@/services/storage/budget-access', () => ({ assertActiveBudgetProfile: jest.fn() }));
jest.mock('@/services/storage/budget-read', () => ({ getBudgetSummary: jest.fn() }));
jest.mock('@/services/storage/local-db', () => ({
  queryAll: jest.fn(),
  queryFirst: jest.fn(),
  toLocalId: (value: string) => value,
  withProfileDb: jest.fn(),
}));
jest.mock('../../notifications/api/reminders.api', () => ({
  refreshEventReminders: jest.fn(async () => undefined),
}));

const profile = { dbName: 'giftmate-profile-1.db', serverUserId: null };
const runAsync = jest.fn(async () => ({ changes: 1, lastInsertRowId: 1 }));

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .mocked(withProfileDb)
    .mockImplementation(async (_profile, work) => work({ runAsync } as never) as never);
});

test('tick hoặc hoàn tác một việc thì đối soát lại lịch nhắc của đúng dịp', async () => {
  jest
    .mocked(queryFirst)
    .mockResolvedValueOnce({ occurrenceId: '5' })
    .mockResolvedValueOnce({ eventId: '1' });

  await setTaskDone(profile, '11', true);

  expect(runAsync).toHaveBeenCalledWith(expect.stringContaining('completed_at'), '11');
  expect(refreshEventReminders).toHaveBeenCalledWith(profile, '1');
});

test('thêm việc mới vào dịp đã xong hết thì đặt lại lịch nhắc', async () => {
  jest.mocked(queryFirst).mockResolvedValueOnce({ eventId: '1' });

  await addTask(profile, '5', 'Gói quà', null);

  expect(runAsync).toHaveBeenCalledWith(expect.stringContaining('INSERT'), '5', 'Gói quà', null);
  expect(refreshEventReminders).toHaveBeenCalledWith(profile, '1');
});

test('lỗi đối soát lịch nhắc không làm hỏng việc đã lưu', async () => {
  jest
    .mocked(queryFirst)
    .mockResolvedValueOnce({ occurrenceId: '5' })
    .mockResolvedValueOnce({ eventId: '1' });
  jest.mocked(refreshEventReminders).mockRejectedValueOnce(new Error('OS busy'));

  await expect(setTaskDone(profile, '11', false)).resolves.toBeUndefined();
});
