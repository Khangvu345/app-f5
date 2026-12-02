import { act, renderHook } from '@testing-library/react-native';

import type { LocalProfile } from '@/types/local-storage';

import { useProfileQuery } from './useProfileQuery';

const profileA: LocalProfile = { dbName: 'giftmate-profile-1.db', serverUserId: '101' };
const profileB: LocalProfile = { dbName: 'giftmate-profile-2.db', serverUserId: '102' };
let mockProfile = profileA;

jest.mock('expo-router', () => ({
  useFocusEffect(callback: () => (() => void) | void) {
    const { useEffect } = jest.requireActual('react');
    useEffect(callback, [callback]);
  },
}));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { profile: LocalProfile }) => unknown) =>
    selector({ profile: mockProfile }),
}));

function pendingRead() {
  let resolve = (_data: string) => {};
  const promise = new Promise<string>((callback) => {
    resolve = callback;
  });
  return { promise, resolve };
}

beforeEach(() => {
  mockProfile = profileA;
});

test('only the latest result survives overlapping reloads', async () => {
  const first = pendingRead();
  const second = pendingRead();
  const third = pendingRead();
  const load = jest
    .fn()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise)
    .mockReturnValueOnce(third.promise);
  const view = await renderHook(() => useProfileQuery(load));

  await act(() => view.result.current.reload());
  await act(() => view.result.current.reload());
  expect(load).toHaveBeenCalledTimes(3);
  expect(view.result.current.state.status).toBe('loading');
  await act(() => third.resolve('latest'));
  await act(() => first.resolve('first'));
  await act(() => second.resolve('older'));

  expect(view.result.current.state).toEqual({ status: 'ready', data: 'latest' });
});

test('a reload retained by an old action reads the active profile after switching accounts', async () => {
  const pendingB = pendingRead();
  const load = jest
    .fn()
    .mockResolvedValueOnce('account A')
    .mockReturnValueOnce(pendingB.promise)
    .mockResolvedValueOnce('refreshed B');
  const view = await renderHook(() => useProfileQuery(load));
  expect(view.result.current.state).toEqual({ status: 'ready', data: 'account A' });
  const reloadFromA = view.result.current.reload;

  mockProfile = profileB;
  await view.rerender({});
  expect(view.result.current.state.status).toBe('loading');
  await act(() => reloadFromA());
  expect(load.mock.calls).toEqual([[profileA], [profileB], [profileB]]);
  await act(() => pendingB.resolve('older B'));

  expect(view.result.current.state).toEqual({ status: 'ready', data: 'refreshed B' });
});
