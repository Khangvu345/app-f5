import type { GiftSuggestion, GiftSuggestionFormValues } from '../types/ai-gifts.types';
import { getMockGiftSuggestions } from '../utils/mock-suggestions';

export function generateGiftSuggestions(values: GiftSuggestionFormValues): GiftSuggestion[] {
  return getMockGiftSuggestions(values);
}
