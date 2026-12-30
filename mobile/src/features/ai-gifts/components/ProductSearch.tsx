import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';

import { useProductSearch } from '../hooks/useProductSearch';
import { resultDestination } from '../services/result-storage';
import { selectionTags } from '../services/suggestions';

import { ProfileAdditions } from './ProfileAdditions';
import { ResultViewer } from './ResultViewer';

interface Props {
  refresh: () => Promise<void>;
  exhausted: boolean;
}

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.selected]}
    >
      <Text style={[styles.chipText, selected && styles.activeText]}>
        {selected ? '✓ ' : ''}
        {label}
      </Text>
    </Pressable>
  );
}

function ExtraTag({ label, onAdd }: { label: string; onAdd: (value: string) => void }) {
  const [value, setValue] = useState('');
  function add() {
    if (!value.trim()) return;
    onAdd(value.trim());
    setValue('');
  }
  return (
    <View style={styles.row}>
      <TextInput
        style={[styles.field, styles.amount]}
        placeholder={`Thêm ${label.toLowerCase()}`}
        placeholderTextColor={colors.placeholder}
        accessibilityLabel={`Thêm ${label.toLowerCase()}`}
        value={value}
        onChangeText={setValue}
        onSubmitEditing={add}
        returnKeyType="done"
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Chọn thêm ${label.toLowerCase()}`}
        style={styles.chip}
        disabled={!value.trim()}
        onPress={add}
      >
        <Text style={styles.activeText}>+ Thêm</Text>
      </Pressable>
    </View>
  );
}

export function ProductSearch({ refresh, exhausted }: Props) {
  const { people, person, draft, isBusy, error, result, retry, choose, change, submit, cancel } =
    useProductSearch(refresh);
  const [closed, setClosed] = useState<string>();
  const groups = person
    ? ([
        { field: 'interests', label: 'Sở thích', options: person.likes },
        { field: 'occupations', label: 'Nghề nghiệp', options: person.occupations ?? [] },
        { field: 'avoid', label: 'Cần tránh', options: person.avoids },
      ] as const)
    : [];
  return (
    <>
      <View style={styles.panel}>
        <Text style={styles.label}>Tặng ai?</Text>
        {people?.length ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}
            keyboardShouldPersistTaps="handled"
          >
            {people.map((item) => (
              <Choice
                key={item.id}
                label={item.name}
                selected={item.id === person?.id}
                onPress={() => {
                  if (!draft || person?.id !== item.id) void choose(item.id);
                }}
              />
            ))}
          </ScrollView>
        ) : people ? (
          <Button title="Thêm người nhận" onPress={() => router.push('/recipients/new')} />
        ) : !error ? (
          <Text>Đang tải hồ sơ…</Text>
        ) : null}

        {person && draft ? (
          <>
            <Text style={styles.label}>Dịp tặng</Text>
            <TextInput
              style={styles.field}
              accessibilityLabel="Dịp tặng"
              placeholder="Nhập hoặc chọn một dịp"
              placeholderTextColor={colors.placeholder}
              value={draft.occasion}
              onChangeText={(occasion) => change({ occasion, occurrenceId: null })}
            />
            <View style={styles.wrap}>
              {[
                ...new Set([
                  ...(person.nextOccasion ? [person.nextOccasion.label] : []),
                  'Sinh nhật',
                  'Kỷ niệm',
                  'Tốt nghiệp',
                ]),
              ].map((occasion) => (
                <Choice
                  key={occasion}
                  label={occasion}
                  selected={draft.occasion === occasion}
                  onPress={() =>
                    change({
                      occasion,
                      occurrenceId:
                        person.nextOccasion?.label === occasion
                          ? (person.nextOccasion.occurrenceId ?? null)
                          : null,
                    })
                  }
                />
              ))}
            </View>
            <ProfileAdditions
              key={person.id}
              person={person}
              draft={draft}
              change={change}
              revision={result?.requestId}
              reload={() => void choose(person.id)}
            />
            <Text style={styles.label}>Ngân sách (₫)</Text>
            <View style={styles.row}>
              <TextInput
                accessibilityLabel="Mức tối thiểu"
                keyboardType="number-pad"
                placeholder="Từ 0"
                placeholderTextColor={colors.placeholder}
                style={[styles.field, styles.amount]}
                value={draft.minimum}
                onChangeText={(minimum) => change({ minimum })}
              />
              <TextInput
                accessibilityLabel="Mức tối đa"
                keyboardType="number-pad"
                placeholder="Đến (bắt buộc)"
                placeholderTextColor={colors.placeholder}
                style={[styles.field, styles.amount]}
                value={draft.maximum}
                onChangeText={(maximum) => change({ maximum })}
              />
            </View>
            {groups.map(({ field, label, options }) => (
              <View key={person.id + field} style={styles.group}>
                <Text style={styles.label}>{label}</Text>
                <View style={styles.wrap}>
                  {selectionTags([...options, ...draft[field]]).map((tag) => {
                    const matches = (value: string) => value.toLowerCase() === tag.toLowerCase();
                    const isSelected = draft[field].some(matches);
                    return (
                      <Choice
                        key={tag}
                        label={tag}
                        selected={isSelected}
                        onPress={() =>
                          change({
                            [field]: isSelected
                              ? draft[field].filter((value) => !matches(value))
                              : [...draft[field], tag],
                          })
                        }
                      />
                    );
                  })}
                </View>
                <ExtraTag
                  label={label}
                  onAdd={(value) => {
                    const current = draft[field];
                    const next = selectionTags([...current, value]);
                    if (next.length !== current.length) change({ [field]: next });
                  }}
                />
              </View>
            ))}
            <Text style={styles.label}>Lời nhắn cho AI · tùy chọn</Text>
            <TextInput
              accessibilityLabel="Lời nhắn cho AI"
              multiline
              style={styles.field}
              value={draft.instruction}
              onChangeText={(instruction) => change({ instruction })}
              placeholder="Ví dụ, ưu tiên quà nhỏ gọn"
              placeholderTextColor={colors.placeholder}
            />
            <Text style={styles.note}>
              Khi có kết quả, ứng dụng sẽ bổ sung hồ sơ trên máy. Thông tin mâu thuẫn chờ bạn xác
              nhận. Ngân sách và lời nhắn chỉ dùng cho lần này. Tránh nhập thông tin riêng tư vào
              lời nhắn.
            </Text>
            {isBusy ? (
              <>
                <Text accessibilityLiveRegion="polite" style={styles.note}>
                  Đang tìm sản phẩm trong ngân sách…
                </Text>
                <Button title="Hủy tìm kiếm" variant="secondary" onPress={cancel} />
              </>
            ) : (
              <Button
                title={retry ? 'Thử lại' : result ? 'Danh sách mới' : 'Gợi ý sản phẩm'}
                onPress={() => void submit(retry)}
                disabled={exhausted && !retry}
              />
            )}
          </>
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
      </View>
      {result?.status === 'EMPTY' ? (
        <Text style={styles.note}>
          Không có quà phù hợp với yêu cầu và ngân sách này. Bạn vẫn giữ nguyên lượt.
        </Text>
      ) : null}
      {result?.suggestions.length ? (
        <Text style={styles.heading}>
          {result.suggestions.length} gợi ý cho {person?.name}
        </Text>
      ) : null}
      {result?.suggestions[0]?.caution ? (
        <Text style={styles.note}>{result.suggestions[0].caution}</Text>
      ) : null}
      {result?.suggestions.length && person && draft ? (
        closed === result.requestId ? (
          <Button title="Mở danh sách sản phẩm" onPress={() => setClosed(undefined)} />
        ) : (
          <ResultViewer
            key={result.requestId}
            items={result.suggestions}
            destination={resultDestination(person, draft)}
            title={'Gợi ý cho ' + person.name}
            onClose={() => setClosed(result.requestId)}
          />
        )
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface, padding: spacing.md, borderRadius: radius.xl, gap: 12 },
  heading: { fontFamily: fonts.bold, fontSize: fontSize.lg, color: colors.text },
  label: { fontFamily: fonts.semiBold, fontSize: fontSize.md, color: colors.text },
  row: { flexDirection: 'row', gap: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  group: { gap: spacing.sm },
  chip: {
    borderColor: colors.borderSoft,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    minHeight: 42,
    justifyContent: 'center',
  },
  selected: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.textMuted, fontFamily: fonts.medium, fontSize: fontSize.sm },
  activeText: { color: colors.primaryDark },
  field: {
    color: colors.text,
    backgroundColor: colors.background,
    minHeight: 48,
    padding: 12,
    borderRadius: radius.md,
    fontFamily: fonts.regular,
    fontSize: fontSize.base,
  },
  amount: { flex: 1 },
  note: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  error: { color: colors.danger, fontFamily: fonts.medium, fontSize: fontSize.sm },
});
