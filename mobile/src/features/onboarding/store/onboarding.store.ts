import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

import type { Relationship } from '@/features/recipients/types/recipients.types';

import type { PermissionPrompt } from '../types/onboarding.types';

const COMPLETED_KEY = 'onboarding_completed_v1';

interface OnboardingState {
  isLoaded: boolean;
  /** Đã xem xong hoặc bỏ qua onboarding trên thiết bị này. */
  isCompleted: boolean;
  name: string;
  relationship: Relationship | null;
  /** Bảng xin quyền thông báo cần hiện ở Trang chủ, `null` = không hiện. */
  permissionPrompt: PermissionPrompt | null;
  load: () => Promise<void>;
  complete: () => Promise<void>;
  setName: (name: string) => void;
  setRelationship: (relationship: Relationship | null) => void;
  setPermissionPrompt: (prompt: PermissionPrompt | null) => void;
  resetDraft: () => void;
}

export const useOnboardingStore = create<OnboardingState>((set, get) => ({
  isLoaded: false,
  isCompleted: false,
  name: '',
  relationship: null,
  permissionPrompt: null,
  async load() {
    if (get().isLoaded) return;
    try {
      const raw = await SecureStore.getItemAsync(COMPLETED_KEY);
      set({ isCompleted: raw === '1' });
    } catch {
      // Không đọc được thì coi như chưa xong; onboarding có nút Bỏ qua nên không chặn người dùng.
    }
    set({ isLoaded: true });
  },
  async complete() {
    set({ isCompleted: true, isLoaded: true });
    try {
      await SecureStore.setItemAsync(COMPLETED_KEY, '1');
    } catch {
      // Vẫn có hiệu lực trong phiên hiện tại; lần mở sau nếu đã có dữ liệu cũng sẽ bỏ qua onboarding.
    }
  },
  setName(name) {
    set({ name });
  },
  setRelationship(relationship) {
    set({ relationship });
  },
  setPermissionPrompt(permissionPrompt) {
    set({ permissionPrompt });
  },
  resetDraft() {
    set({ name: '', relationship: null });
  },
}));
