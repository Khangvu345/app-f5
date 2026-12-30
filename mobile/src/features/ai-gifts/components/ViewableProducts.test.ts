import type { ProductSuggestion } from '../services/suggestions';

import { VisibleIntervals, cardVisibility } from './ViewableProducts';

it('đếm một giây liên tục và một lần sau khi rời ngưỡng hoặc về nền', () => {
  jest.useFakeTimers();
  try {
    const tracker = new VisibleIntervals();
    const record = jest.fn().mockResolvedValue(undefined);
    const p = { productId: '9007199254740993' } as ProductSuggestion;
    tracker.update([p], record);
    jest.advanceTimersByTime(900);
    tracker.update([], record);
    jest.advanceTimersByTime(500);
    expect(record).not.toHaveBeenCalled();
    tracker.update([p], record);
    jest.advanceTimersByTime(999);
    tracker.clear();
    tracker.update([p], record);
    jest.advanceTimersByTime(999);
    expect(record).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(record).toHaveBeenCalledTimes(1);
    tracker.update([], record);
    tracker.update([p], record);
    jest.advanceTimersByTime(2000);
    expect(record).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});

it('kiểm tra biên 49% và 50% bằng phép đo của FlatList', () => {
  const Helper = jest.requireActual(
    '@react-native/virtualized-lists/Lists/ViewabilityHelper',
  ).default;
  const helper = new Helper(cardVisibility);
  const props = { data: [1], getItemCount: () => 1 };
  const metrics = { getCellMetrics: () => ({ offset: 0, length: 100 }) };
  expect(helper.computeViewableItems(props, 51, 100, metrics)).toEqual([]);
  expect(helper.computeViewableItems(props, 50, 100, metrics)).toEqual([0]);
});
