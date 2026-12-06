import type { GiftSuggestion, GiftSuggestionFormValues } from '../types/ai-gifts.types';

const MOCK_PRODUCTS: readonly Omit<GiftSuggestion, 'reason' | 'searchUrl'>[] = [
  {
    id: 'gift-notebook',
    name: 'Sổ tay bìa da tối giản',
    category: 'Học tập và viết lách',
    estimatedVnd: 150000,
  },
  {
    id: 'gift-headphones',
    name: 'Tai nghe Bluetooth',
    category: 'Công nghệ và âm nhạc',
    estimatedVnd: 450000,
  },
  {
    id: 'gift-thermos',
    name: 'Bình giữ nhiệt',
    category: 'Đồ dùng cá nhân',
    estimatedVnd: 250000,
  },
  {
    id: 'gift-desk-lamp',
    name: 'Đèn bàn đọc sách',
    category: 'Học tập và trang trí',
    estimatedVnd: 350000,
  },
  {
    id: 'gift-mini-plant',
    name: 'Chậu cây để bàn mini',
    category: 'Cây cảnh và trang trí',
    estimatedVnd: 120000,
  },
  {
    id: 'gift-care-set',
    name: 'Bộ quà chăm sóc cá nhân',
    category: 'Chăm sóc cá nhân',
    estimatedVnd: 320000,
  },
  {
    id: 'gift-speaker',
    name: 'Loa Bluetooth mini',
    category: 'Công nghệ và âm nhạc',
    estimatedVnd: 600000,
  },
];

const KEYWORDS: Readonly<Record<string, readonly string[]>> = {
  'gift-notebook': ['sách', 'viết', 'học', 'văn phòng', 'ghi chú'],
  'gift-headphones': ['nhạc', 'âm nhạc', 'công nghệ', 'tai nghe', 'game'],
  'gift-thermos': ['thể thao', 'du lịch', 'đi làm', 'tiện ích', 'bình nước'],
  'gift-desk-lamp': ['sách', 'đọc', 'học', 'làm việc', 'trang trí'],
  'gift-mini-plant': ['cây', 'thiên nhiên', 'trang trí', 'nhà cửa'],
  'gift-care-set': ['làm đẹp', 'chăm sóc', 'mỹ phẩm', 'skincare'],
  'gift-speaker': ['nhạc', 'âm nhạc', 'công nghệ', 'loa'],
};

const OCCASION_LABELS: Record<GiftSuggestionFormValues['occasion'], string> = {
  BIRTHDAY: 'sinh nhật',
  ANNIVERSARY: 'kỷ niệm',
  GRADUATION: 'tốt nghiệp',
  HOLIDAY: 'dịp lễ',
  OTHER: 'dịp đặc biệt',
};

export function getMockGiftSuggestions(values: GiftSuggestionFormValues): GiftSuggestion[] {
  const interests = values.interests.trim().toLocaleLowerCase('vi');
  const candidates = MOCK_PRODUCTS.filter(
    (product) => values.budgetVnd === null || product.estimatedVnd <= values.budgetVnd,
  );
  const ranked = [...candidates].sort((first, second) => {
    const score = (id: string) =>
      (KEYWORDS[id] ?? []).reduce(
        (total, keyword) => total + (interests.includes(keyword) ? 1 : 0),
        0,
      );
    return score(second.id) - score(first.id);
  });

  return ranked.slice(0, 3).map((product) => {
    const hasInterestMatch = (KEYWORDS[product.id] ?? []).some((keyword) =>
      interests.includes(keyword),
    );
    const reason = hasInterestMatch
      ? `Phù hợp với sở thích ${values.interests.trim()} và dịp ${OCCASION_LABELS[values.occasion]}.`
      : `Một lựa chọn dễ cân nhắc cho dịp ${OCCASION_LABELS[values.occasion]}, ` +
        'nằm trong ngân sách dự kiến.';
    return {
      ...product,
      reason,
      searchUrl: `https://www.google.com/search?q=${encodeURIComponent(product.name)}`,
    };
  });
}
