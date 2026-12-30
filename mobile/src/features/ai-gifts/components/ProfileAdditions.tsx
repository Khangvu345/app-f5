import { useEffect, useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import {
  RELATIONSHIPS,
  RELATIONSHIP_LABELS,
  type RecipientDetail,
} from '@/features/recipients/types/recipients.types';
import { colors, fonts, spacing } from '@/theme';
import { toApiError } from '@/utils/api-error';

import {
  currentSession,
  recipientOccasions,
  proposals,
  resolveProposal,
  type Proposal,
  type OccasionChoice,
} from '../services/result-storage';
import type { GiftDraft } from '../services/suggestions';

const labels = { name: 'Tên', relationship: 'Quan hệ', birth: 'Ngày sinh' };
export function ProfileAdditions({
  person,
  draft,
  change,
  revision,
  reload,
}: {
  person: RecipientDetail;
  draft: GiftDraft;
  change: (next: Partial<GiftDraft>) => void;
  revision?: string;
  reload: () => void;
}) {
  const [isExpanded, setExpanded] = useState(false);
  const [pending, setPending] = useState<Proposal[]>([]);
  const [occasions, setOccasions] = useState<OccasionChoice[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let isLive = true;
    async function readProfile() {
      const { profile } = currentSession();
      const [fields, occasions] = await Promise.all([
        proposals(profile, person.id),
        recipientOccasions(profile, person.id),
      ]);
      if (isLive) {
        setPending(fields);
        setOccasions(occasions);
      }
    }
    void readProfile().catch((e) => {
      if (isLive) setError(toApiError(e).message);
    });
    return () => {
      isLive = false;
    };
  }, [person, revision]);
  async function resolve(p: Proposal, accept: boolean) {
    try {
      await resolveProposal(currentSession(), person.id, p, accept);
      reload();
    } catch (e) {
      setError(toApiError(e).message);
    }
  }
  return (
    <View style={{ gap: 8 }}>
      {occasions.map((o) => (
        <Button
          key={o.occurrenceId ?? o.occasion}
          title={o.occasion}
          variant="secondary"
          onPress={() => change(o)}
        />
      ))}
      <Button
        title={isExpanded ? 'Thu gọn hồ sơ' : 'Bổ sung thông tin hồ sơ'}
        variant="secondary"
        onPress={() => setExpanded(!isExpanded)}
      />
      {isExpanded ? (
        <>
          <TextInput
            accessibilityLabel="Tên đề xuất"
            placeholder={person.name}
            maxLength={150}
            value={draft.proposedName ?? ''}
            onChangeText={(proposedName) => change({ proposedName })}
          />
          <TextInput
            accessibilityLabel="Ngày sinh đề xuất"
            placeholder="Ngày sinh dd/mm/yyyy"
            value={draft.proposedBirth ?? ''}
            onChangeText={(proposedBirth) => change({ proposedBirth })}
          />
          <Text>Quan hệ đề xuất</Text>
          {RELATIONSHIPS.map((key) => (
            <Button
              key={key}
              title={RELATIONSHIP_LABELS[key]}
              variant={draft.proposedRelationship === key ? 'primary' : 'secondary'}
              onPress={() => change({ proposedRelationship: key })}
            />
          ))}
        </>
      ) : null}
      {pending.map((p) => {
        const value =
          p.field === 'relationship'
            ? RELATIONSHIP_LABELS[p.value as keyof typeof RELATIONSHIP_LABELS]
            : p.value;
        const current =
          p.field === 'name'
            ? person.name
            : p.field === 'birth'
              ? [person.birthDay, person.birthMonth, person.birthYear]
                  .map((part) => part ?? '—')
                  .join('/')
              : person.relationship
                ? RELATIONSHIP_LABELS[person.relationship]
                : 'Chưa có';
        return (
          <Card key={p.field + p.value} style={{ padding: spacing.md, gap: spacing.sm }}>
            <Text
              accessibilityRole="header"
              style={{ fontFamily: fonts.semiBold, color: colors.text }}
            >
              Xác nhận thay đổi · {labels[p.field]}
            </Text>
            <Text>Hiện tại · {current}</Text>
            <Text style={{ color: colors.primaryDark }}>Đề xuất · {value}</Text>
            <Text style={{ color: colors.textMuted }}>Hồ sơ chỉ thay đổi khi bạn xác nhận.</Text>
            <Button
              title="Dùng giá trị mới"
              onPress={() =>
                Alert.alert(
                  'Thay giá trị chính?',
                  labels[p.field] + ' · ' + current + ' → ' + value,
                  [
                    { text: 'Hủy', style: 'cancel' },
                    { text: 'Xác nhận', onPress: () => void resolve(p, true) },
                  ],
                )
              }
            />
            <Button
              title="Giữ giá trị hiện tại"
              variant="secondary"
              onPress={() => void resolve(p, false)}
            />
          </Card>
        );
      })}
      {error ? <Text accessibilityRole="alert">{error}</Text> : null}
    </View>
  );
}
