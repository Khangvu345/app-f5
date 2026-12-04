import { listRecipientItems } from '../api/recipients.api';
import type { RecipientListItem } from '../types/recipients.types';

import { filterRecipients, useRecipientsStore } from './recipients.store';

jest.mock('../api/recipients.api', () => ({ listRecipientItems: jest.fn() }));

const item = (
  name: string,
  relationship: RecipientListItem['relationship'],
): RecipientListItem => ({
  id: name,
  name,
  relationship,
  nextOccasion: null,
});
const ITEMS = [item('Mẹ', 'FAMILY'), item('Hà Vy', 'FRIEND'), item('Anh Tuấn', 'COLLEAGUE')];

describe('filterRecipients', () => {
  it('filters by name ignoring case', () => {
    expect(filterRecipients(ITEMS, ' hà ', null).map((i) => i.id)).toEqual(['Hà Vy']);
  });

  it('filters by relationship', () => {
    expect(filterRecipients(ITEMS, '', 'FAMILY').map((i) => i.id)).toEqual(['Mẹ']);
  });

  it('returns everything without filters', () => {
    expect(filterRecipients(ITEMS, '', null)).toHaveLength(3);
  });
});

test('a slow response from A cannot replace B, even if local IDs coincide', async () => {
  let resolveA!: (items: RecipientListItem[]) => void;
  const pending = new Promise<RecipientListItem[]>((resolve) => {
    resolveA = resolve;
  });
  const a = { dbName: 'giftmate-profile-1.db', serverUserId: '10' };
  const b = { dbName: 'giftmate-profile-2.db', serverUserId: '20' };
  jest
    .mocked(listRecipientItems)
    .mockResolvedValueOnce([ITEMS[0]])
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce([ITEMS[1]]);
  const { load, reset } = useRecipientsStore.getState();
  reset();
  await load(a);
  const slow = load(a);
  const current = load(b);
  expect(useRecipientsStore.getState().items).toEqual([]);
  await current;
  resolveA([ITEMS[0]]);
  await slow;
  expect(useRecipientsStore.getState()).toMatchObject({
    profileDbName: b.dbName,
    items: [ITEMS[1]],
  });
});
