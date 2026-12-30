import { Feather } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { colors, fonts, fontSize, radius } from '@/theme';
import type { AdminUser } from '@/types/admin';

const STATUS_LABELS: Record<AdminUser['status'], string> = {
  ACTIVE: 'Đang hoạt động',
  DISABLED: 'Đã vô hiệu hóa',
  DELETED: 'Đã xóa',
};

interface Props {
  user: AdminUser;
  divided: boolean;
  isUpdating: boolean;
  isBusy: boolean;
  onChangePlan: () => void;
}

export function AdminUserRow({
  user,
  divided,
  isUpdating,
  isBusy,
  onChangePlan,
}: Props) {
  const isAdmin = user.role === 'ADMIN';
  const isPremium = user.planType === 'PREMIUM';
  const rowContent = (
    <>
      {isAdmin ? (
        <View style={styles.adminAvatar}>
          <Feather
            name="shield"
            size={17}
            color={colors.primary}
          />
        </View>
      ) : (
        <Avatar
          name={user.displayName}
          size={36}
        />
      )}
      <View style={styles.rowBody}>
        <Text
          style={styles.rowTitle}
          numberOfLines={1}
        >
          {user.displayName}
        </Text>
        {user.email ? (
          <Text
            style={styles.rowEmail}
            numberOfLines={1}
          >
            {user.email}
          </Text>
        ) : null}
        <Text
          style={styles.rowMeta}
          numberOfLines={1}
        >
          {STATUS_LABELS[user.status]} · #{user.id}
        </Text>
      </View>
      <View style={styles.rowEnd}>
        <Badge
          label={isPremium ? 'Premium' : 'Free'}
          tone={isPremium ? 'primary' : 'neutral'}
        />
        {isAdmin ? <Text style={styles.roleLabel}>Quản trị</Text> : null}
      </View>
    </>
  );
  const rowStyle = [styles.row, divided && styles.divided];
  if (isAdmin || user.status === 'DELETED') {
    return <View style={rowStyle}>{rowContent}</View>;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={
        isPremium ? 'Chuyển sang Free' : 'Chuyển sang Premium'
      }
      accessibilityState={{ disabled: isUpdating, busy: isBusy }}
      disabled={isUpdating}
      style={({ pressed }) => [...rowStyle, pressed && styles.rowPressed]}
      onPress={onChangePlan}
    >
      {rowContent}
      {isBusy ? (
        <ActivityIndicator
          size="small"
          color={colors.primary}
        />
      ) : (
        <Feather
          name="chevron-right"
          size={17}
          color={colors.placeholder}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 8,
  },
  divided: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  rowPressed: { backgroundColor: colors.primarySoft },
  adminAvatar: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.base,
    color: colors.text,
  },
  rowEmail: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
  rowMeta: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.placeholder,
  },
  rowEnd: {
    alignItems: 'flex-end',
    gap: 3,
  },
  roleLabel: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
});
