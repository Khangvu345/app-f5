import { useState } from 'react';
import { Keyboard, Pressable, ScrollView, Text, View } from 'react-native';

import { Avatar } from '@/components/ui/Avatar';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { TextField } from '@/components/ui/TextField';
import type { Choice } from '@/services/storage/gifts';
import { colors } from '@/theme';

import { searchKey, styles } from './gift-controls';

interface Props {
  label: string;
  choices: Choice[];
  value: string;
  onSelect: (id: string) => void;
  onAddRecipient?: () => void;
}

export function GiftPicker({ label, choices, value, onSelect, onAddRecipient }: Props) {
  const [isOpen, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const current = choices.find((c) => c.id === value);
  const visible = choices.filter((c) => searchKey(c.name).includes(searchKey(query)));
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.caption}>
        {label}
        {onAddRecipient ? (
          <Text style={styles.required}> *</Text>
        ) : (
          <Text style={styles.muted}> (không bắt buộc)</Text>
        )}
      </Text>
      <Pressable
        style={[styles.field, styles.line]}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: current?.name }}
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
      >
        <Text style={[styles.info, styles.label]}>{current?.name ?? 'Chọn người nhận'}</Text>
        <Icon name="chevron-down" size={18} />
      </Pressable>
      {isOpen ? (
        <BottomSheet
          isVisible
          title={onAddRecipient ? 'Chọn người nhận' : 'Chọn dịp tặng'}
          onClose={close}
        >
          {onAddRecipient ? (
            <TextField label="Tìm người nhận" value={query} onChangeText={setQuery} />
          ) : null}
          <ScrollView style={{ maxHeight: 300, flexShrink: 1 }} keyboardShouldPersistTaps="handled">
            {visible.length ? (
              visible.map((c) => (
                <Pressable
                  key={c.id}
                  accessibilityRole="button"
                  accessibilityLabel={c.name}
                  accessibilityState={{ selected: value === c.id }}
                  style={[styles.line, styles.option]}
                  onPress={() => {
                    onSelect(c.id);
                    close();
                  }}
                >
                  {onAddRecipient ? <Avatar name={c.name} size={36} /> : null}
                  <Text style={[styles.info, styles.label]}>{c.name}</Text>
                  {value === c.id ? <Icon name="checkmark" color={colors.primary} /> : null}
                </Pressable>
              ))
            ) : (
              <Text style={styles.muted}>Không tìm thấy người nhận.</Text>
            )}
          </ScrollView>
          {onAddRecipient ? (
            <Button
              title="Thêm người nhận"
              onPress={() => {
                close();
                onAddRecipient();
              }}
            />
          ) : null}
          <Button title="Đóng" variant="secondary" onPress={close} />
        </BottomSheet>
      ) : null}
    </View>
  );
}
