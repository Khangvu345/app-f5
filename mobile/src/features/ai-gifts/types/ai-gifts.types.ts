export type GiftOccasion = 'BIRTHDAY' | 'ANNIVERSARY' | 'GRADUATION' | 'HOLIDAY' | 'OTHER';
export type GiftFeedback = 'LIKE' | 'DISLIKE';

export interface GiftSuggestionFormValues {
  recipientId: string;
  occasion: GiftOccasion;
  interests: string;
  budgetVnd: number | null;
}

export interface GiftSuggestion {
  id: string;
  name: string;
  category: string;
  estimatedVnd: number;
  reason: string;
  searchUrl: string;
}

export interface GiftSuggestionSaveInput {
  recipientId: string;
  occasion: GiftOccasion;
  suggestion: GiftSuggestion;
  feedback: GiftFeedback | null;
}

export type SaveSuggestionResult = 'saved' | 'duplicate' | 'limit-reached';
