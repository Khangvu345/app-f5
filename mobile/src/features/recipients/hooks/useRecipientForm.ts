import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { newOperationId } from '@/services/storage/local-db';
import { useAuthStore } from '@/store/auth.store';

import {
  createRecipient,
  deleteRecipient,
  getDeleteImpact,
  getRecipientDetail,
  RecipientInUseError,
  updateRecipient,
} from '../api/recipients.api';
import type { DeleteImpact, RecipientFormValues } from '../types/recipients.types';
import { hasErrors, validateForm, type FormErrors } from '../utils/recipientForm';

type FormStatus = 'loading' | 'ready' | 'notFound' | 'error';

export const EMPTY_FORM: RecipientFormValues = {
  name: '',
  relationship: null,
  gender: '',
  occupations: [],
  ageGroup: null,
  birthDay: '',
  birthMonth: '',
  birthYear: '',
  likes: [],
  avoids: [],
  notes: '',
};

const TABS_RECIPIENTS = '/(app)/(tabs)/recipients';

interface RecipientFormState {
  status: FormStatus;
  values: RecipientFormValues;
  errors: FormErrors;
  isSaving: boolean;
  saveError: string | null;
  isLimitReached: boolean;
  /** Tác động khi xóa: có giá trị nghĩa là đang mở hộp thoại xác nhận. */
  deleteImpact: DeleteImpact | null;
  isDeleting: boolean;
  isEditing: boolean;
  setValue: <K extends keyof RecipientFormValues>(key: K, value: RecipientFormValues[K]) => void;
  submit: () => void;
  requestDelete: () => void;
  confirmDelete: (removeViews: boolean) => void;
  cancelDelete: () => void;
  dismissLimit: () => void;
}

function removesProfileData(old: RecipientFormValues, next: RecipientFormValues) {
  for (const key of ['name', 'relationship', 'gender', 'ageGroup', 'notes'] as const) {
    if (old[key] && old[key] !== next[key]) return true;
  }
  return (['likes', 'avoids', 'occupations'] as const).some((key) =>
    (old[key] ?? []).some((value) => !next[key]?.includes(value)),
  );
}

export function useRecipientForm(recipientId?: string): RecipientFormState {
  const profile = useAuthStore((state) => state.profile);
  const isEditing = recipientId !== undefined;
  const originalValues = useRef<RecipientFormValues | null>(null);
  const originalBirth = useRef<string | undefined>(undefined);
  const [status, setStatus] = useState<FormStatus>(isEditing ? 'loading' : 'ready');
  const [values, setValues] = useState<RecipientFormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isLimitReached, setIsLimitReached] = useState(false);
  const [deleteImpact, setDeleteImpact] = useState<DeleteImpact | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  // Một mã thao tác cho mỗi lần mở form để bấm Lưu nhiều lần không tạo trùng.
  const operationId = useRef(newOperationId('recipient'));

  useEffect(() => {
    if (!profile || recipientId === undefined) return;
    let isCurrent = true;
    void (async () => {
      try {
        const detail = await getRecipientDetail(profile, recipientId);
        if (!isCurrent) return;
        if (!detail) {
          setStatus('notFound');
          return;
        }
        originalBirth.current = JSON.stringify([
          detail.birthDay,
          detail.birthMonth,
          detail.birthYear,
        ]);
        const loaded = {
          name: detail.name,
          gender: detail.gender ?? '',
          occupations: detail.occupations ?? [],
          relationship: detail.relationship,
          ageGroup: detail.ageGroup,
          birthDay: detail.birthDay === null ? '' : String(detail.birthDay),
          birthMonth: detail.birthMonth === null ? '' : String(detail.birthMonth),
          birthYear: detail.birthYear === null ? '' : String(detail.birthYear),
          likes: detail.likes,
          avoids: detail.avoids,
          notes: detail.notes ?? '',
        };
        originalValues.current = loaded;
        setValues(loaded);
        setErrors(detail.birthError ? { birth: detail.birthError } : {});
        setStatus('ready');
      } catch {
        if (isCurrent) setStatus('error');
      }
    })();
    return () => {
      isCurrent = false;
    };
  }, [profile, recipientId]);

  const setValue = useCallback(
    <K extends keyof RecipientFormValues>(key: K, value: RecipientFormValues[K]) => {
      setValues((current) => ({ ...current, [key]: value }));
      setErrors({});
      setSaveError(null);
    },
    [],
  );

  const submit = useCallback(() => {
    if (!profile || isSaving) return;
    const found = validateForm(values, isEditing);
    if (isEditing && originalBirth.current) {
      const old = JSON.parse(originalBirth.current) as (number | null)[];
      const next = [values.birthDay, values.birthMonth, values.birthYear];
      if (old.some((part, index) => part !== null && !next[index].trim())) {
        found.birth = 'Hãy giữ các phần ngày sinh đã biết.';
      }
    }
    setErrors(found);
    if (hasErrors(found)) return;
    setIsSaving(true);
    setSaveError(null);
    const save = async () => {
      if (useAuthStore.getState().profile?.dbName !== profile.dbName) {
        setIsSaving(false);
        return;
      }
      try {
        if (recipientId === undefined) {
          const outcome = await createRecipient(profile, values, operationId.current);
          if (outcome === 'limit-reached') {
            setIsLimitReached(true);
            return;
          }
        } else {
          await updateRecipient(profile, recipientId, values, originalBirth.current);
        }
        router.back();
      } catch {
        setSaveError('Không lưu được hồ sơ. Vui lòng thử lại.');
      } finally {
        setIsSaving(false);
      }
    };
    const nextBirth = JSON.stringify([
      values.birthDay ? Number(values.birthDay) : null,
      values.birthMonth ? Number(values.birthMonth) : null,
      values.birthYear ? Number(values.birthYear) : null,
    ]);
    const old = originalBirth.current
      ? (JSON.parse(originalBirth.current) as (number | null)[])
      : [];
    const next = JSON.parse(nextBirth) as (number | null)[];
    if (isEditing && old.some((v, i) => v !== null && v !== next[i])) {
      Alert.alert('Đổi ngày sinh?', 'Xác nhận thay đổi ngày sinh đã lưu.', [
        { text: 'Giữ ngày cũ', style: 'cancel', onPress: () => setIsSaving(false) },
        { text: 'Xác nhận', onPress: () => void save() },
      ]);
    } else if (originalValues.current && removesProfileData(originalValues.current, values)) {
      Alert.alert('Thay đổi dữ liệu hồ sơ?', 'Xác nhận thay thế hoặc gỡ thông tin đã lưu.', [
        { text: 'Hủy', style: 'cancel', onPress: () => setIsSaving(false) },
        { text: 'Xác nhận', onPress: () => void save() },
      ]);
    } else void save();
  }, [profile, isSaving, values, recipientId, isEditing]);

  const requestDelete = useCallback(() => {
    if (!profile || recipientId === undefined) return;
    void (async () => {
      try {
        setDeleteImpact(await getDeleteImpact(profile, recipientId));
      } catch {
        setSaveError('Không kiểm tra được dữ liệu liên quan. Vui lòng thử lại.');
      }
    })();
  }, [profile, recipientId]);

  const confirmDelete = useCallback(
    (removeViews = false) => {
      if (!profile || recipientId === undefined || isDeleting) return;
      setIsDeleting(true);
      void (async () => {
        try {
          await deleteRecipient(profile, recipientId, removeViews);
          setDeleteImpact(null);
          router.dismissAll();
          router.replace(TABS_RECIPIENTS);
        } catch (error) {
          if (error instanceof RecipientInUseError) setDeleteImpact(error.impact);
          else {
            setDeleteImpact(null);
            setSaveError('Không xóa được hồ sơ. Vui lòng thử lại.');
          }
        } finally {
          setIsDeleting(false);
        }
      })();
    },
    [profile, recipientId, isDeleting],
  );

  return {
    status,
    values,
    errors,
    isSaving,
    saveError,
    isLimitReached,
    deleteImpact,
    isDeleting,
    isEditing,
    setValue,
    submit,
    requestDelete,
    confirmDelete,
    cancelDelete: () => setDeleteImpact(null),
    dismissLimit: () => setIsLimitReached(false),
  };
}
