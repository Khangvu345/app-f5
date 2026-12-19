import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { AppState, FlatList } from 'react-native';

import type { ProductSuggestion } from '../services/suggestions';

/** A timer covers one uninterrupted interval at or above 50% on the focused list. */
export class VisibleIntervals {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private recorded = new Set<string>();
  update(items: ProductSuggestion[], record: (item: ProductSuggestion) => Promise<void>) {
    const visible = new Set(items.map((p) => p.productId));
    for (const [id, timer] of this.timers) {
      if (!visible.has(id)) {
        clearTimeout(timer);
        this.timers.delete(id);
      }
    }
    for (const item of items) {
      const id = item.productId;
      if (this.recorded.has(id) || this.timers.has(id)) continue;
      this.timers.set(
        id,
        setTimeout(() => {
          this.timers.delete(id);
          this.recorded.add(id);
          void record(item).catch(() => this.recorded.delete(id));
        }, 1000),
      );
    }
  }
  clear() {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }
}
export const cardVisibility = { itemVisiblePercentThreshold: 50 };
export function ViewableProducts({
  items,
  record,
  render,
}: {
  items: ProductSuggestion[];
  record: (p: ProductSuggestion) => Promise<void>;
  render: (p: ProductSuggestion, index: number) => ReactElement;
}) {
  const [intervals] = useState(() => new VisibleIntervals());
  const visible = useRef<ProductSuggestion[]>([]);
  const active = useRef(AppState.currentState === 'active');
  const focused = useRef(false);
  const callback = useRef(record);
  useEffect(() => {
    callback.current = record;
  }, [record]);
  const sync = useCallback(() => {
    if (active.current && focused.current) {
      intervals.update(visible.current, (p) => callback.current(p));
    } else intervals.clear();
  }, [intervals]);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      sync();
      return () => {
        focused.current = false;
        intervals.clear();
      };
    }, [intervals, sync]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      active.current = state === 'active';
      sync();
    });
    const blur = AppState.addEventListener('blur', () => {
      active.current = false;
      sync();
    });
    const focus = AppState.addEventListener('focus', () => {
      active.current = AppState.currentState === 'active';
      sync();
    });
    return () => {
      blur.remove();
      focus.remove();
      sub.remove();
      intervals.clear();
    };
  }, [intervals, sync]);
  const changed = useCallback(
    ({ viewableItems }: { viewableItems: { isViewable: boolean; item: ProductSuggestion }[] }) => {
      visible.current = viewableItems.filter((v) => v.isViewable).map((v) => v.item);
      sync();
    },
    [sync],
  );
  return (
    <FlatList
      data={items}
      keyExtractor={(p) => p.suggestionId}
      renderItem={({ item, index }) => render(item, index)}
      viewabilityConfig={cardVisibility}
      onViewableItemsChanged={changed}
      contentContainerStyle={{ padding: 16, gap: 16 }}
    />
  );
}
