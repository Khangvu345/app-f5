import { useState } from 'react';

import { updateDisplayName } from '@/store/account-actions';
import { useAuthStore } from '@/store/auth.store';
import { toApiError } from '@/utils/api-error';

import { validateDisplayName } from '../utils/accountValidation';

export function useEditProfile() {
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);

  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const submit = async (): Promise<boolean> => {
    const validationError = validateDisplayName(displayName);

    if (validationError) {
      setError(validationError);
      return false;
    }

    setIsSaving(true);
    setError(null);
    setIsSuccess(false);

    try {
      if (!profile) throw new Error('Vui lòng đăng nhập lại để sửa hồ sơ.');
      await updateDisplayName(profile, displayName.trim());
      setIsSuccess(true);
      return true;
    } catch (e) {
      setError(toApiError(e).message);
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  return {
    displayName,
    setDisplayName,
    error,
    isSaving,
    isSuccess,
    submit,
  };
}
