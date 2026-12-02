import { create } from 'zustand';

import type { LocalProfile } from '@/types/local-storage';

import { listRecipientItems } from '../api/recipients.api';
import type { Relationship, RecipientListItem } from '../types/recipients.types';

type ListStatus = 'idle' | 'loading' | 'ready' | 'error';
type RelationshipFilter = Relationship | 'UNSPECIFIED' | null;

interface RecipientsState {
  items: RecipientListItem[];
  status: ListStatus;
  profileDbName: string | null;
  query: string;
  relationship: RelationshipFilter;
  load: (profile: LocalProfile) => Promise<void>;
  setQuery: (query: string) => void;
  setRelationship: (relationship: RelationshipFilter) => void;
  reset: () => void;
}

const INITIAL = {
  items: [] as RecipientListItem[],
  status: 'idle' as ListStatus,
  profileDbName: null as string | null,
  query: '',
  relationship: null as RelationshipFilter,
};

let loadRequest = 0;

export const useRecipientsStore = create<RecipientsState>((set, get) => ({
  ...INITIAL,
  async load(profile) {
    const request = ++loadRequest;
    if (get().profileDbName !== profile.dbName) {
      set({ ...INITIAL, profileDbName: profile.dbName, status: 'loading' });
    } else if (get().status !== 'ready') {
      set({ status: 'loading' });
    }
    try {
      const items = await listRecipientItems(profile);
      if (request === loadRequest) set({ items, status: 'ready' });
    } catch {
      if (request === loadRequest) set({ status: 'error' });
    }
  },
  setQuery: (query) => set({ query }),
  setRelationship: (relationship) => set({ relationship }),
  reset: () => {
    loadRequest++;
    set(INITIAL);
  },
}));

/** Lọc theo tên (không phân biệt hoa thường, bỏ dấu cách thừa) và theo quan hệ. */
export function filterRecipients(
  items: readonly RecipientListItem[],
  query: string,
  relationship: RelationshipFilter,
): RecipientListItem[] {
  const needle = query.trim().toLowerCase();
  return items.filter(
    (item) =>
      (relationship === null ||
        item.relationship === (relationship === 'UNSPECIFIED' ? null : relationship)) &&
      (needle === '' || item.name.toLowerCase().includes(needle)),
  );
}
