import { useState } from 'react';

import { toApiError } from '@/utils/api-error';

import { accountApi } from '../api/account.api';
import { hasPasswordErrors, validatePassword } from '../utils/accountValidation';

export function useChangePassword() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const submit = async (): Promise<boolean> => {
    const validationErrors = validatePassword({ currentPassword, newPassword }, confirmPassword);

    setErrors(validationErrors);
    setError(null);
    setIsSuccess(false);

    if (hasPasswordErrors(validationErrors)) return false;

    setIsSaving(true);

    try {
      await accountApi.changePassword({ currentPassword, newPassword });

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setErrors({});
      setIsSuccess(true);

      return true;
    } catch (e) {
      const apiError = toApiError(e);

      if (apiError.code === 'WRONG_PASSWORD') {
        setError('Mật khẩu hiện tại không chính xác.');
      } else {
        setError(apiError.message);
      }

      return false;
    } finally {
      setIsSaving(false);
    }
  };

  return {
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    errors,
    error,
    isSaving,
    isSuccess,
    submit,
  };
}
