import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';

import { PREFERENCE_MAX } from '../utils/recipientForm';

interface Props {
  title: string;
  optionalText?: string;
  tags: readonly string[];
  tone: 'primary' | 'warning';
  placeholder: string;
  onChange: (tags: string[]) => void;
}

/**
 * Sở thích (`primary`): luôn hiện ô nhập kèm nút Thêm.
 * Điều cần tránh (`warning`): chip "+ Thêm" mở ô nhập.
 */
export function TagEditor({ title, optionalText, tags, tone, placeholder, onChange }: Props) {
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [isInputOpen, setIsInputOpen] = useState(tone === 'primary');
  const isDuplicate = tags.some(
    (tag) => tag !== editing && tag.toLowerCase() === draft.trim().toLowerCase(),
  );
  const canSave = Boolean(draft.trim()) && !isDuplicate;

  function resetInput() {
    setDraft('');
    setEditing(null);
    setIsInputOpen(tone === 'primary');
  }

  function handleSave() {
    const value = draft.trim();
    if (!canSave) return;
    onChange(
      editing === null ? [...tags, value] : tags.map((tag) => (tag === editing ? value : tag)),
    );
    resetInput();
  }

  return (
    <View style={styles.section}>
      <Text style={styles.title}>
        {title}
        {optionalText ? <Text style={styles.optional}> {optionalText}</Text> : null}
      </Text>
      <View style={styles.chips}>
        {tags.map((tag) => {
          const color = tone === 'primary' ? colors.primaryDark : colors.warningText;
          return (
            <View key={tag} style={[styles.tag, tone === 'warning' && styles.warningTag]}>
              <Text style={[styles.tagLabel, { color }]}>{tag}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Sửa ${tag}`}
                hitSlop={4}
                onPress={() => {
                  setEditing(tag);
                  setDraft(tag);
                  setIsInputOpen(true);
                }}
              >
                <Icon name="pencil-outline" size={16} color={color} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Bỏ ${tag}`}
                hitSlop={4}
                onPress={() => {
                  onChange(tags.filter((item) => item !== tag));
                  if (editing === tag) resetInput();
                }}
              >
                <Icon name="close" size={16} color={color} />
              </Pressable>
            </View>
          );
        })}
        {tone === 'warning' && !isInputOpen ? (
          <Chip label="+ Thêm" tone="add" onPress={() => setIsInputOpen(true)} />
        ) : null}
      </View>
      {isInputOpen ? (
        <View style={styles.inputRow}>
          <TextInput
            accessibilityLabel={editing === null ? placeholder : `Sửa ${title.toLowerCase()}`}
            placeholder={placeholder}
            placeholderTextColor={colors.placeholder}
            value={draft}
            maxLength={PREFERENCE_MAX}
            returnKeyType="done"
            onChangeText={setDraft}
            onSubmitEditing={handleSave}
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${editing === null ? 'Thêm' : 'Lưu'} ${title.toLowerCase()}`}
            disabled={!canSave}
            onPress={handleSave}
            style={[styles.add, !canSave && styles.addDisabled]}
          >
            <Text style={styles.addLabel}>{editing === null ? 'Thêm' : 'Lưu'}</Text>
          </Pressable>
          {editing !== null ? (
            <Pressable accessibilityRole="button" onPress={resetInput} style={styles.add}>
              <Text style={styles.addLabel}>Hủy</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm + 2 },
  title: { fontFamily: fonts.semiBold, fontSize: fontSize.sm, color: colors.text },
  optional: { fontFamily: fonts.regular, color: colors.textMuted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    maxWidth: '100%',
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  warningTag: { backgroundColor: colors.warningSoft },
  tagLabel: { flexShrink: 1, fontFamily: fonts.regular, fontSize: fontSize.base },
  inputRow: { flexDirection: 'row', gap: spacing.sm },
  input: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm + 4,
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    color: colors.text,
  },
  add: {
    minHeight: 44,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  addDisabled: { opacity: 0.5 },
  addLabel: { fontFamily: fonts.semiBold, fontSize: fontSize.base, color: colors.primary },
});
