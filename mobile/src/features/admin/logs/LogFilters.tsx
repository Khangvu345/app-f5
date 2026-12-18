import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';
import type { AiStatus } from '@/types/admin';

import { adminStyles } from '../shared/AdminScreen';
import { FilterPanel } from '../shared/FilterPanel';

export const STATUS_FILTERS: { label: string; value?: AiStatus }[] = [
  { label: 'Tất cả' },
  { label: 'Lỗi AI', value: 'FAILED' },
  { label: 'Một phần', value: 'PARTIAL' },
  { label: 'Thành công', value: 'GENERATED' },
  { label: 'Đang chờ', value: 'QUEUED' },
  { label: 'Không có kết quả', value: 'EMPTY' },
];

export interface LogFilter {
  from: string;
  to: string;
  model: string;
  errorCode: string;
  productId: string;
  requestId: string;
}

interface Props {
  filter: LogFilter;
  onChange: (filter: LogFilter) => void;
  onApply: (requestOnly?: boolean) => boolean;
  status?: AiStatus;
  onStatusChange: (status?: AiStatus) => void;
  hasAdvancedFilter: boolean;
  validation: string;
}

export function LogFilters({
  filter,
  onChange,
  onApply,
  status,
  onStatusChange,
  hasAdvancedFilter,
  validation,
}: Props) {
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  return (
    <View style={styles.controls}>
      <View>
        <View style={styles.search}>
          <Feather
            name="search"
            color={colors.textMuted}
            size={19}
          />
          <TextInput
            accessibilityLabel="Tìm theo mã yêu cầu"
            placeholder="Tìm theo mã yêu cầu"
            placeholderTextColor={colors.textMuted}
            value={filter.requestId}
            onChangeText={(requestId) => onChange({ ...filter, requestId })}
            onSubmitEditing={() => onApply(true)}
            returnKeyType="search"
            keyboardType="number-pad"
            style={styles.searchInput}
          />
          {filter.requestId ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Áp dụng mã yêu cầu"
              onPress={() => {
                Keyboard.dismiss();
                onApply(true);
              }}
              style={styles.searchAction}
            >
              <Feather
                name="arrow-right"
                color={colors.primary}
                size={19}
              />
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bộ lọc nhật ký"
            accessibilityState={{ expanded: isFilterOpen }}
            style={styles.searchAction}
            onPress={() => {
              Keyboard.dismiss();
              setIsFilterOpen(!isFilterOpen);
            }}
          >
            <Feather
              name="filter"
              color={hasAdvancedFilter ? colors.primary : colors.text}
              size={19}
            />
          </Pressable>
        </View>
        <FilterPanel isOpen={isFilterOpen}>
          <View style={styles.filterCard}>
            <TextField
              label="Từ ngày (YYYY-MM-DD)"
              value={filter.from}
              onChangeText={(from) => onChange({ ...filter, from })}
            />
            <TextField
              label="Đến ngày (YYYY-MM-DD)"
              value={filter.to}
              onChangeText={(to) => onChange({ ...filter, to })}
            />
            <TextField
              label="Model"
              value={filter.model}
              onChangeText={(model) => onChange({ ...filter, model })}
            />
            <TextField
              label="Mã lỗi"
              value={filter.errorCode}
              onChangeText={(errorCode) => onChange({ ...filter, errorCode })}
              autoCapitalize="characters"
            />
            <TextField
              label="Mã sản phẩm"
              value={filter.productId}
              onChangeText={(productId) => onChange({ ...filter, productId })}
              keyboardType="number-pad"
            />
            <Button
              title="Lọc nhật ký"
              onPress={() => {
                Keyboard.dismiss();
                if (onApply()) setIsFilterOpen(false);
              }}
            />
          </View>
        </FilterPanel>
      </View>
      {validation ? (
        <Text
          accessibilityRole="alert"
          style={adminStyles.error}
        >
          {validation}
        </Text>
      ) : null}
      <ScrollView
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        {STATUS_FILTERS.map((option) => {
          const isSelected = option.value === status;
          return (
            <Pressable
              key={option.label}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              style={[styles.chip, isSelected && styles.chipSelected]}
              onPress={() => onStatusChange(option.value)}
            >
              <Text
                style={[
                  styles.chipText,
                  isSelected && styles.chipSelectedText,
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  controls: { gap: spacing.md },
  search: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingLeft: spacing.md,
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    alignSelf: 'stretch',
    minWidth: 0,
    fontFamily: fonts.regular,
    fontSize: fontSize.base,
    color: colors.text,
  },
  searchAction: {
    width: 40,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  chips: { gap: spacing.sm },
  chip: {
    minHeight: 34,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 13,
    backgroundColor: colors.surface,
  },
  chipSelected: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  chipText: {
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
    color: colors.text,
  },
  chipSelectedText: { color: colors.surface },
});
