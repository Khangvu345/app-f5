import { useCallback, useEffect, useState } from 'react';

import { createIdea } from '@/features/gifts/api/gifts.api';
import { listRecipientSummaries } from '@/features/recipients/api/recipients.api';
import { useAuthStore } from '@/store/auth.store';

import { generateGiftSuggestions } from '../services/ai-gifts.service';
import type {
  GiftFeedback,
  GiftSuggestion,
  GiftSuggestionFormValues,
} from '../types/ai-gifts.types';

const INITIAL_VALUES: GiftSuggestionFormValues = {
  recipientId: '',
  occasion: 'BIRTHDAY',
  interests: '',
  budgetVnd: null,
};

export function useAiGiftSuggestions() {
  const profile = useAuthStore((state) => state.profile);

  const [values, setValues] = useState<GiftSuggestionFormValues>(INITIAL_VALUES);
  const [recipients, setRecipients] = useState<{ value: string; label: string }[]>([]);
  const [suggestions, setSuggestions] = useState<GiftSuggestion[]>([]);
  const [feedbacks, setFeedbacks] = useState<Record<string, GiftFeedback | null>>({});
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');

  useEffect(() => {
    if (!profile) return;

    let isActive = true;

    listRecipientSummaries(profile)
      .then((items) => {
        if (!isActive) return;

        setRecipients(
          items.map((item) => ({
            value: item.id,
            label: item.name,
          })),
        );
      })
      .catch(() => {
        if (isActive) {
          setErrorMessage('Không thể tải danh sách người nhận.');
        }
      });

    return () => {
      isActive = false;
    };
  }, [profile]);

  const generateSuggestions = useCallback(() => {
    if (!values.recipientId) {
      setErrorMessage('Vui lòng chọn người nhận quà.');
      setSuggestions([]);
      return;
    }

    const results = generateGiftSuggestions(values);

    setSuggestions(results);
    setFeedbacks({});
    setErrorMessage('');
    setNoticeMessage('');

    if (results.length === 0) {
      setErrorMessage('Không tìm thấy gợi ý phù hợp. Hãy thử thay đổi sở thích hoặc ngân sách.');
    }
  }, [values]);

  const updateFeedback = useCallback((suggestionId: string, feedback: GiftFeedback | null) => {
    setFeedbacks((current) => ({
      ...current,
      [suggestionId]: feedback,
    }));
  }, []);

  const saveSuggestion = useCallback(
    async (suggestion: GiftSuggestion) => {
      if (!profile) {
        setErrorMessage('Không tìm thấy hồ sơ người dùng. Vui lòng đăng nhập lại.');
        return;
      }

      if (!values.recipientId) {
        setErrorMessage('Vui lòng chọn người nhận quà.');
        return;
      }

      if (savedIds.includes(suggestion.id)) return;

      try {
        setIsSaving(true);
        setErrorMessage('');
        setNoticeMessage('');

        const result = await createIdea(profile, {
          recipientId: values.recipientId,
          occurrenceId: null,
          name: suggestion.name,
          category: suggestion.category,
          estimatedVnd: suggestion.estimatedVnd,
          productUrl: suggestion.searchUrl,
          note: suggestion.reason,
        });

        if (result === 'limit-reached') {
          setErrorMessage('Bạn đã đạt giới hạn số lượng ý tưởng quà.');
          return;
        }

        setSavedIds((current) => [...current, suggestion.id]);

        setNoticeMessage(
          result === 'already-created'
            ? 'Ý tưởng này đã có trong Bộ sưu tập.'
            : 'Đã lưu ý tưởng quà thành công.',
        );
      } catch {
        setErrorMessage('Không thể lưu ý tưởng. Vui lòng thử lại.');
      } finally {
        setIsSaving(false);
      }
    },
    [profile, values.recipientId, savedIds],
  );

  return {
    values,
    setValues,
    recipients: profile ? recipients : [],
    suggestions,
    feedbacks,
    savedIds,
    isSaving,
    errorMessage,
    noticeMessage,
    generateSuggestions,
    updateFeedback,
    saveSuggestion,
  };
}
