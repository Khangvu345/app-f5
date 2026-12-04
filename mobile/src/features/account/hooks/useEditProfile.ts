import { useState } from 'react';

import { useAuthStore } from '@/store/auth.store';
import { toApiError } from '@/utils/api-error';

import { accountApi } from '../api/account.api';
import { validateDisplayName } from '../utils/accountValidation';

export function useEditProfile() {
  const user = useAuthStore((state) => state.user);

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
      const newName = displayName.trim();

      await accountApi.updateProfile({ displayName: newName });

      const currentUser = useAuthStore.getState().user;

      if (currentUser) {
        useAuthStore.setState({
          user: { ...currentUser, displayName: newName },
        });
      }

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
