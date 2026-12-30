import * as SecureStore from 'expo-secure-store';

import type { LocalProfile } from '@/types/local-storage';
import type { OnboardingDraft } from '@/types/onboarding-draft';

import { newOperationId } from './local-db';
import { linkedGuestProfiles } from './local-storage';
import { onboardingDraftKey } from './onboarding-draft-cleanup';

export type { OnboardingDraft };

/** Bản cũ dùng chung một khóa cho cả thiết bị; chỉ còn dùng để chuyển dữ liệu sang khóa theo hồ sơ. */
const LEGACY_KEY = 'onboarding_draft_v1';

/** Mỗi hồ sơ một khóa, nên hồ sơ khác không đọc, ghi hay xóa được nháp này. */
function keyFor(profile: Pick<LocalProfile, 'dbName'>): string {
  return onboardingDraftKey(profile.dbName);
}

function parseDraft(raw: string | null): OnboardingDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<OnboardingDraft> | null;
    if (!value || typeof value.name !== 'string' || !value.name.trim()) return null;
    return {
      name: value.name,
      relationship: value.relationship ?? null,
      occasion: value.occasion ?? null,
      knownBirthDay: value.knownBirthDay ?? '',
      knownBirthMonth: value.knownBirthMonth ?? '',
      knownBirthYear: value.knownBirthYear ?? '',
      recipientId: value.recipientId ?? null,
      recipientOperationId: value.recipientOperationId || newOperationId('draft-recipient'),
      eventOperationId: value.eventOperationId || newOperationId('draft-event'),
    };
  } catch {
    return null;
  }
}

async function readKey(key: string): Promise<OnboardingDraft | null> {
  try {
    return parseDraft(await SecureStore.getItemAsync(key));
  } catch {
    return null;
  }
}

export async function saveOnboardingDraft(
  profile: LocalProfile,
  draft: OnboardingDraft,
): Promise<void> {
  await SecureStore.setItemAsync(keyFor(profile), JSON.stringify(draft));
}

export async function clearOnboardingDraft(profile: LocalProfile): Promise<void> {
  await SecureStore.deleteItemAsync(keyFor(profile));
}

/**
 * Đọc nháp của đúng hồ sơ đang mở. Nếu hồ sơ Khách đã được gộp vào hồ sơ này khi đăng nhập,
 * nháp của Khách được chuyển sang cùng với ID người nhận mới sau khi gộp.
 */
export async function readOnboardingDraft(profile: LocalProfile): Promise<OnboardingDraft | null> {
  const own = await readKey(keyFor(profile));
  if (own) return own;

  const sources = await linkedGuestProfiles(profile).catch(() => []);
  for (const source of sources) {
    const draft = await readKey(keyFor(source));
    if (!draft) continue;
    const mapped = draft.recipientId ? source.recipientIds[draft.recipientId] : undefined;
    const moved: OnboardingDraft =
      draft.recipientId && !mapped
        ? // Người nhận không còn trong bản gộp: quay về trạng thái cần tạo lại, với mã thao tác mới.
          { ...draft, recipientId: null, recipientOperationId: newOperationId('draft-recipient') }
        : { ...draft, recipientId: mapped ?? null };
    await saveOnboardingDraft(profile, moved);
    await SecureStore.deleteItemAsync(keyFor(source)).catch(() => undefined);
    return moved;
  }

  // Nháp bản cũ chỉ được tạo từ onboarding của Khách, nên chỉ giao cho hồ sơ Khách.
  if (profile.serverUserId === null) {
    const legacy = await readKey(LEGACY_KEY);
    if (legacy) {
      await saveOnboardingDraft(profile, legacy);
      await SecureStore.deleteItemAsync(LEGACY_KEY).catch(() => undefined);
      return legacy;
    }
  }
  return null;
}
