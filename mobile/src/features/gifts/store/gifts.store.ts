import { create } from 'zustand';

import type { LocalProfile } from '@/services/storage/local-storage';

import { deleteGift, listGifts, transitionGift } from '../api/gifts.api';
import type { Gift, GiftTransitionInput } from '../types/gifts.types';

interface GiftsState {
  gifts: Gift[];
  isLoading: boolean;
  errorMessage: string | null;
  load: (profile: LocalProfile) => Promise<void>;
  transition: (profile: LocalProfile, id: string, input: GiftTransitionInput) => Promise<void>;
  remove: (profile: LocalProfile, id: string) => Promise<void>;
  reset: () => void;
}

let latestRequest = 0;
let profileName: string | null = null;

export const useGiftsStore = create<GiftsState>((set, get) => ({
  gifts: [],
  isLoading: false,
  errorMessage: null,

  async load(profile) {
    const request = ++latestRequest;
    if (profileName !== profile.dbName) {
      profileName = profile.dbName;
      set({ gifts: [], isLoading: true, errorMessage: null });
    } else set({ isLoading: true, errorMessage: null });
    try {
      const gifts = await listGifts(profile);
      if (request === latestRequest) set({ gifts, isLoading: false });
    } catch {
      if (request === latestRequest) {
        set({ isLoading: false, errorMessage: 'Không tải được bộ sưu tập quà. Vui lòng thử lại.' });
      }
    }
  },

  async transition(profile, id, input) {
    await transitionGift(profile, id, input);
    if (profileName === profile.dbName) await get().load(profile);
  },

  async remove(profile, id) {
    await deleteGift(profile, id);
    if (profileName === profile.dbName) await get().load(profile);
  },

  reset() {
    latestRequest++;
    profileName = null;
    set({ gifts: [], isLoading: false, errorMessage: null });
  },
}));
