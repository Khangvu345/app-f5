import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius } from '@/theme';
import type { AccountRequest } from '@/types/account';
import type { AiConfig } from '@/types/admin';

import { adminStyles } from '../shared/AdminScreen';
import { priceDate, priceRates } from '../shared/ai-cost';

import { PriceForm } from './PriceForm';

interface Props {
  config: AiConfig;
  session: AccountRequest;
  onSave: (next: AiConfig) => void;
}

export function PriceSettings({ config, session, onSave }: Props) {
  const { model, current, history } = config;
  const [isEditing, setEditing] = useState(false);
  const [isExpanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState('');

  return (
    <View style={adminStyles.stack}>
      <View style={styles.row}>
        <Text
          style={styles.title}
          accessibilityRole="header"
        >
          Cấu hình chi phí
        </Text>
        {model ? (
          <Pressable
            hitSlop={8}
            accessibilityRole="button"
            onPress={() => {
              setNotice('');
              setEditing(true);
            }}
          >
            <Text style={styles.link}>
              {current ? 'Sửa đơn giá' : 'Đặt đơn giá'}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View style={[styles.surface, adminStyles.panel]}>
        <Text style={adminStyles.muted}>Mô hình Gemini · Chỉ xem</Text>
        <Text style={styles.title}>{model || 'Chưa cấu hình model'}</Text>
        {current ? (
          <>
            <Text style={adminStyles.muted}>Đơn giá trên 1 triệu token</Text>
            <Text style={styles.rate}>{priceRates(current)}</Text>
            <Text style={adminStyles.muted}>
              Giá #{current.id} · Áp dụng từ {priceDate(current)}
            </Text>
          </>
        ) : model ? (
          <Text style={adminStyles.error}>Mô hình này chưa có đơn giá.</Text>
        ) : null}
        {notice ? (
          <Text
            accessibilityLiveRegion="polite"
            style={styles.rate}
          >
            {notice}
          </Text>
        ) : null}
        {history.length ? (
          <Pressable
            style={styles.divided}
            accessibilityRole="button"
            accessibilityState={{ expanded: isExpanded }}
            onPress={() => setExpanded(!isExpanded)}
          >
            <Text style={styles.link}>
              {isExpanded ? 'Ẩn lịch sử' : 'Lịch sử đơn giá'} (
              {history.length})
            </Text>
          </Pressable>
        ) : null}
        {isExpanded
          ? history.map((price) => (
              <View
                key={price.id}
                style={styles.divided}
              >
                <Text style={styles.rate}>
                  #{price.id} · {priceDate(price)}
                </Text>
                <Text style={adminStyles.text}>{priceRates(price)}</Text>
                <Text style={adminStyles.muted}>
                  Admin #{price.createdBy}
                </Text>
              </View>
            ))
          : null}
      </View>
      {isEditing && model ? (
        <PriceForm
          session={session}
          model={model}
          current={current}
          onClose={() => setEditing(false)}
          onSave={(next) => {
            setEditing(false);
            setNotice('Đã lưu đơn giá.');
            onSave(next);
          }}
        />
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  surface: { backgroundColor: colors.surface, borderRadius: radius.xl },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    flexShrink: 1,
    fontSize: 15,
    fontFamily: fonts.bold,
    color: colors.text,
  },
  link: { fontSize: 13, fontFamily: fonts.semiBold, color: colors.primary },
  rate: {
    fontSize: 14,
    fontFamily: fonts.semiBold,
    color: colors.primaryDark,
  },
  divided: {
    borderTopColor: colors.divider,
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 5,
  },
});
