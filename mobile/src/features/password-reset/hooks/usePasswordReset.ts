import { useEffect, useState } from 'react';

import { authApi } from '@/services/api/auth.api';
import { toApiError } from '@/utils/api-error';

import { validateReset } from '../utils/validateReset';

export function usePasswordReset() {
  const [step, setStep] = useState<'email' | 'code' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  function clearFields() {
    setCode('');
    setPassword('');
    setConfirmation('');
    setError(null);
  }

  function changeEmail() {
    clearFields();
    setSeconds(0);
    setStep('email');
  }

  async function sendCode() {
    if (isBusy || seconds > 0) return;
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError('Vui lòng nhập email hợp lệ.');
      return;
    }
    setIsBusy(true);
    setError(null);
    try {
      await authApi.requestPasswordReset(address);
      setEmail(address);
      setCode('');
      setSeconds(60);
      setStep('code');
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setIsBusy(false);
    }
  }

  async function submit() {
    if (isBusy) return;
    const problem = validateReset(code, password, confirmation);
    if (problem) {
      setError(problem);
      return;
    }
    setIsBusy(true);
    setError(null);
    try {
      await authApi.resetPassword(email, code, password);
      clearFields();
      setEmail('');
      setSeconds(0);
      setStep('done');
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setIsBusy(false);
    }
  }

  return {
    step,
    email,
    code,
    password,
    confirmation,
    isBusy,
    seconds,
    error,
    setEmail,
    setCode,
    setPassword,
    setConfirmation,
    changeEmail,
    sendCode,
    submit,
  };
}
