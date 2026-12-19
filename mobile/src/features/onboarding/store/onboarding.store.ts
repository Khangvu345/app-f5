import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

import type { Relationship } from '@/features/recipients/types/recipients.types';

import type { PermissionPrompt } from '../types/onboarding.types';

const COMPLETED_KEY = 'onboarding_completed_v1';

export interface BirthDraft {
  birthDay: string;
  birthMonth: string;
  birthYear: string;
}

interface OnboardingState extends BirthDraft {
  isLoaded: boolean;
  /** Đã xem xong hoặc bỏ qua onboarding trên thiết bị này. */
  isCompleted: boolean;
  name: string;
  relationship: Relationship | null;
  /** ID người nhận đã lưu trong phiên này; khi có, không tạo lại người nhận nữa. */
  savedRecipientId: string | null;
  /** Bảng xin quyền thông báo cần hiện ở Trang chủ, `null` = không hiện. */
  permissionPrompt: PermissionPrompt | null;
  load: () => Promise<void>;
  complete: () => Promise<void>;
  setName: (name: string) => void;
  setRelationship: (relationship: Relationship | null) => void;
  setBirth: (birth: Partial<BirthDraft>) => void;
  setSavedRecipientId: (id: string) => void;
  setPermissionPrompt: (prompt: PermissionPrompt | null) => void;
  resetDraft: () => void;
  /** Đăng xuất hoặc xóa tài khoản: lần dùng sau trên máy được hỏi onboarding lại (Khang, PR #60). */
  resetCompletion: () => Promise<void>;
}

const EMPTY_DRAFT = {
  name: '',
  relationship: null,
  birthDay: '',
  birthMonth: '',
  birthYear: '',
  savedRecipientId: null,
};

export const useOnboardingStore = create<OnboardingState>((set, get) => ({
  isLoaded: false,
  isCompleted: false,
  ...EMPTY_DRAFT,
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
  setBirth(birth) {
    set(birth);
  },
  setSavedRecipientId(savedRecipientId) {
    set({ savedRecipientId });
  },
  setPermissionPrompt(permissionPrompt) {
    set({ permissionPrompt });
  },
  resetDraft() {
    set(EMPTY_DRAFT);
  },
  async resetCompletion() {
    set({ isCompleted: false });
    try {
      await SecureStore.deleteItemAsync(COMPLETED_KEY);
    } catch {
      // Nếu không xóa được, lần mở sau có thể vẫn bỏ qua onboarding; không chặn đăng xuất.
    }
  },
}));
