import type { LocalProfile } from '@/types/local-storage';

import { listGifts } from '../api/gifts.api';
import type { Gift } from '../types/gifts.types';

import { useGiftsStore } from './gifts.store';

jest.mock('../api/gifts.api', () => ({ listGifts: jest.fn() }));

const a: LocalProfile = { dbName: 'giftmate-profile-1.db', serverUserId: '1' };
const b: LocalProfile = { dbName: 'giftmate-profile-2.db', serverUserId: '2' };

beforeEach(() => {
  jest.resetAllMocks();
  useGiftsStore.getState().reset();
});

test('a late response from A cannot replace the visible gifts of B', async () => {
  let resolveA!: (gifts: Gift[]) => void;
  jest.mocked(listGifts).mockImplementation((profile) =>
    profile.dbName === a.dbName
      ? new Promise<Gift[]>((resolve) => {
          resolveA = resolve;
        })
      : Promise.resolve([]),
  );
  const pending = useGiftsStore.getState().load(a);
  await useGiftsStore.getState().load(b);
  resolveA([{ id: '7', name: 'Only A' } as Gift]);
  await pending;
  expect(useGiftsStore.getState().gifts).toEqual([]);
});

test('reset invalidates an in-flight response', async () => {
  let resolve!: (gifts: Gift[]) => void;
  jest.mocked(listGifts).mockReturnValue(
    new Promise<Gift[]>((r) => {
      resolve = r;
    }),
  );
  const pending = useGiftsStore.getState().load(a);
  useGiftsStore.getState().reset();
  resolve([{ id: '1', name: 'Old profile' } as Gift]);
  await pending;
  expect(useGiftsStore.getState().gifts).toEqual([]);
});
