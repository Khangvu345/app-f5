import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Header } from '@/components/ui/Header';
import { Loading } from '@/components/ui/Loading';
import { Screen } from '@/components/ui/Screen';
import { ProfileDataActions } from '@/features/account/components/ProfileDataActions';
import { formatMoney } from '@/features/events/utils/format';
import {
  refreshProfileReminderPrivacy,
  setProfileRemindersEnabled,
} from '@/features/notifications/api/reminders.api';
import { isValidReminderTime } from '@/features/notifications/utils/reminderTime';
import { getBudgetSummary } from '@/services/storage/budget-read';
import {
  readLocalAccountSettings,
  saveLocalAccountSettings,
  type LocalAccountSettings,
} from '@/services/storage/local-storage';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';
import type { BudgetSummary } from '@/types/budget';

function isValidTimeZone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('vi-VN', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

const DEFAULT_SETTINGS: LocalAccountSettings = {
  timezone: 'Asia/Ho_Chi_Minh',
  language: 'vi',
  currency: 'VND',
  remindersEnabled: true,
  reminderTime: '08:00',
  notificationPrivacy: true,
};

export default function AccountSettingsScreen() {
  const profile = useAuthStore((state) => state.profile);
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);

  const year = new Date().getFullYear();

  const [settings, setSettings] = useState<LocalAccountSettings>(DEFAULT_SETTINGS);
  const [budget, setBudget] = useState<BudgetSummary | null>(null);
  const [isLoading, setLoading] = useState(true);
  const [isBudgetLoading, setBudgetLoading] = useState(false);
  const [isSaving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [loadedProfileKey, setLoadedProfileKey] = useState<string | null>(null);

  const initialTimezone = useRef(DEFAULT_SETTINGS.timezone);
  const currentProfileKey = useRef<string | null>(null);

  const profileKey =
    profile && user ? `${profile.dbName}:${profile.serverUserId}:${user.id}` : null;

  useEffect(() => {
    currentProfileKey.current = profileKey;
  }, [profileKey]);

  const isSettingsLoaded = profileKey !== null && loadedProfileKey === profileKey;

  const loadBudget = useCallback(
    async (isActive: () => boolean = () => true) => {
      if (!profile || !user || !profileKey) return;

      setBudgetLoading(true);
      setBudgetError(null);

      try {
        const budgetSummary = await getBudgetSummary({
          profile,
          scope: { type: 'ANNUAL', scopeYear: year },
          currency: 'VND',
        });

        if (!isActive() || currentProfileKey.current !== profileKey) return;

        setBudget(budgetSummary);
      } catch {
        if (isActive() && currentProfileKey.current === profileKey) {
          setBudget(null);
          setBudgetError('Không tải được ngân sách. Bạn có thể thử tải lại.');
        }
      } finally {
        if (isActive() && currentProfileKey.current === profileKey) {
          setBudgetLoading(false);
        }
      }
    },
    [profile, user, profileKey, year],
  );

  const load = useCallback(
    async (isActive: () => boolean = () => true) => {
      if (!profile || !user || profile.serverUserId !== user.id || !profileKey) {
        if (isActive()) {
          setLoadedProfileKey(null);
          setError('Vui lòng đăng nhập để sử dụng cài đặt tài khoản.');
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      setLoadedProfileKey(null);
      setError(null);
      setBudget(null);
      setBudgetError(null);

      let isSettingsLoaded = false;

      try {
        const savedSettings = await readLocalAccountSettings(profile);

        if (!isActive() || currentProfileKey.current !== profileKey) return;

        setSettings(savedSettings);
        initialTimezone.current = savedSettings.timezone;
        setLoadedProfileKey(profileKey);
        isSettingsLoaded = true;
      } catch {
        if (isActive() && currentProfileKey.current === profileKey) {
          setLoadedProfileKey(null);
          setError('Không tải được cài đặt tài khoản. Vui lòng thử tải lại.');
        }
      } finally {
        if (isActive() && currentProfileKey.current === profileKey) {
          setLoading(false);
        }
      }

      if (isSettingsLoaded && isActive() && currentProfileKey.current === profileKey) {
        await loadBudget(isActive);
      }
    },
    [profile, user, profileKey, loadBudget],
  );

  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      void load(() => isActive);

      return () => {
        isActive = false;
      };
    }, [load]),
  );

  const update = <K extends keyof LocalAccountSettings>(key: K, value: LocalAccountSettings[K]) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  const save = async () => {
    if (
      !profile ||
      !user ||
      profile.serverUserId !== user.id ||
      !profileKey ||
      loadedProfileKey !== profileKey ||
      isSaving
    ) {
      if (profileKey && loadedProfileKey !== profileKey) {
        setError('Cài đặt chưa được tải thành công. Vui lòng tải lại trước khi lưu.');
      }
      return;
    }

    const savingProfileKey = profileKey;
    const reminderTime = settings.reminderTime.trim();
    const timezone = settings.timezone.trim();
    const currency = settings.currency.trim().toUpperCase();

    if (!isValidTimeZone(timezone)) {
      setSettings((current) => ({
        ...current,
        timezone: initialTimezone.current,
      }));
      setError('Mã múi giờ không hợp lệ. Vui lòng kiểm tra và thử lại.');
      return;
    }

    if (!isValidReminderTime(reminderTime)) {
      setError('Giờ nhắc phải theo định dạng 24 giờ, ví dụ 08:00.');
      return;
    }

    if (!/^[A-Z]{3}$/.test(currency)) {
      setError('Mã tiền tệ phải gồm 3 chữ cái, ví dụ VND.');
      return;
    }

    setSaving(true);
    setError(null);

    let persistedSettings: LocalAccountSettings | null = null;

    try {
      persistedSettings = await readLocalAccountSettings(profile);

      if (currentProfileKey.current !== savingProfileKey) return;

      await saveLocalAccountSettings(profile, {
        ...persistedSettings,
        timezone,
        language: settings.language,
        currency,
        reminderTime,
        notificationPrivacy: settings.notificationPrivacy,
      });

      const shouldSyncReminders = settings.remindersEnabled !== persistedSettings.remindersEnabled;

      const shouldSyncPrivacy =
        settings.notificationPrivacy !== persistedSettings.notificationPrivacy;

      if (shouldSyncReminders) {
        await setProfileRemindersEnabled(profile, settings.remindersEnabled);
      }

      if (shouldSyncPrivacy) {
        await refreshProfileReminderPrivacy(profile, settings.notificationPrivacy);
      }

      initialTimezone.current = timezone;

      if (currentProfileKey.current === savingProfileKey) {
        setSettings((current) => ({
          ...current,
          timezone,
          currency,
        }));

        Alert.alert('Cài đặt tài khoản', 'Đã lưu cài đặt của bạn.');
      }
    } catch (error) {
      if (persistedSettings) {
        try {
          await saveLocalAccountSettings(profile, persistedSettings);
        } catch {
          if (currentProfileKey.current === savingProfileKey) {
            setError('Không thể khôi phục cài đặt cũ. Vui lòng tải lại màn hình và kiểm tra.');
          }
          return;
        }

        try {
          await setProfileRemindersEnabled(profile, persistedSettings.remindersEnabled);

          await refreshProfileReminderPrivacy(profile, persistedSettings.notificationPrivacy);
        } catch {
          if (currentProfileKey.current === savingProfileKey) {
            setError(
              'Đã khôi phục cài đặt cũ nhưng chưa đồng bộ được lịch nhắc. Vui lòng kiểm tra lại.',
            );
          }
          return;
        }

        if (currentProfileKey.current === savingProfileKey) {
          setSettings(persistedSettings);
          initialTimezone.current = persistedSettings.timezone;
        }
      }

      if (currentProfileKey.current === savingProfileKey) {
        const errorMessages =
          error instanceof AggregateError
            ? error.errors
                .map((item) => (item instanceof Error ? item.message : String(item)))
                .join(' ')
            : error instanceof Error
              ? error.message
              : '';

        const isPermissionDenied = /quyền thông báo/i.test(errorMessages);

        setError(
          isPermissionDenied
            ? 'Bạn chưa cấp quyền thông báo. Cài đặt cũ đã được khôi phục. Vui lòng vào Cài đặt thiết bị để bật quyền thông báo rồi thử lại.'
            : 'Không lưu hoặc đồng bộ được cài đặt. Đã khôi phục trạng thái trước đó.',
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const languageLabel = settings.language === 'vi' ? 'Tiếng Việt' : settings.language;

  const timezoneLabel =
    settings.timezone === 'Asia/Ho_Chi_Minh' ? 'GMT+7 · Việt Nam' : settings.timezone;

  const budgetAmount =
    budget?.budgetAmountX100 === null || !budget
      ? 'Chưa thiết lập'
      : formatMoney(0, budget.budgetAmountX100);

  const actualSpend = budget ? formatMoney(0, budget.actualSpendX100) : '—';

  if (!user || !profile || profile.serverUserId !== user.id) {
    return (
      <Screen isFlush edges={['left', 'right']}>
        <Header variant="bar" title="Cài đặt tài khoản" />
        <View style={styles.center}>
          <Text style={styles.description}>Vui lòng đăng nhập để sử dụng cài đặt tài khoản.</Text>
          <Button title="Đăng nhập" onPress={() => router.push('/(auth)/login')} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen isFlush edges={['left', 'right']}>
      <Header variant="bar" title="Cài đặt tài khoản" />

      {isLoading ? (
        <Loading />
      ) : !isSettingsLoaded ? (
        <View style={styles.center}>
          <Text accessibilityRole="alert" style={styles.error}>
            {error ?? 'Không tải được cài đặt tài khoản.'}
          </Text>
          <Button title="Tải lại cài đặt" onPress={() => void load()} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.sectionTitle}>Thông báo</Text>

          <View style={styles.settingRow}>
            <View style={styles.settingCopy}>
              <Text style={styles.label}>Nhắc nhở chung</Text>
              <Text style={styles.description}>
                Bật hoặc tắt lịch nhắc và cảnh báo ngân sách trên thiết bị. Quy tắc từng sự kiện vẫn
                được giữ.
              </Text>
            </View>
            <Switch
              accessibilityLabel="Bật nhắc nhở chung"
              value={settings.remindersEnabled}
              onValueChange={(value) => update('remindersEnabled', value)}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Giờ nhắc mặc định</Text>
            <TextInput
              accessibilityLabel="Giờ nhắc mặc định"
              value={settings.reminderTime}
              onChangeText={(value) => update('reminderTime', value)}
              placeholder="08:00"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
              style={styles.input}
            />
            <Text style={styles.description}>
              Áp dụng cho cấu hình nhắc mới. Giờ của các quy tắc đã lưu không tự thay đổi.
            </Text>
          </View>

          <View style={styles.settingRow}>
            <View style={styles.settingCopy}>
              <Text style={styles.label}>Chế độ riêng tư</Text>
              <Text style={styles.description}>
                Ẩn tên dịp và nội dung chi tiết trong thông báo trên màn hình khóa.
              </Text>
            </View>
            <Switch
              accessibilityLabel="Chế độ riêng tư thông báo"
              value={settings.notificationPrivacy}
              onValueChange={(value) => update('notificationPrivacy', value)}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
          </View>

          <Text style={styles.sectionTitle}>Cài đặt chung</Text>

          <View style={styles.infoField}>
            <Text style={styles.label}>Ngôn ngữ</Text>
            <Text style={styles.value}>{languageLabel}</Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Múi giờ</Text>
            <TextInput
              accessibilityLabel="Múi giờ"
              value={settings.timezone}
              onChangeText={(value) => update('timezone', value)}
              placeholder="Asia/Ho_Chi_Minh"
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />
            <Text style={styles.description}>{timezoneLabel}</Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Tiền tệ</Text>
            <TextInput
              accessibilityLabel="Tiền tệ"
              value={settings.currency}
              onChangeText={(value) => update('currency', value)}
              style={styles.input}
              autoCapitalize="characters"
              maxLength={3}
            />
          </View>

          <View style={styles.budgetCard}>
            <Text style={styles.label}>Ngân sách năm {year}</Text>
            {isBudgetLoading ? (
              <Text style={styles.description}>Đang tải ngân sách...</Text>
            ) : (
              <>
                <Text style={styles.budgetAmount}>{budgetAmount}</Text>
                <Text style={styles.description}>Đã chi thực tế: {actualSpend}</Text>
              </>
            )}

            {budgetError ? (
              <>
                <Text accessibilityRole="alert" style={styles.error}>
                  {budgetError}
                </Text>
                <Button
                  title="Tải lại ngân sách"
                  variant="secondary"
                  onPress={() => void loadBudget()}
                  loading={isBudgetLoading}
                  disabled={isBudgetLoading}
                />
              </>
            ) : null}

            <Button
              title="Xem và chỉnh sửa ngân sách"
              variant="secondary"
              onPress={() => router.push('/(app)/budget')}
            />
          </View>

          <Button
            title="Lưu cài đặt"
            onPress={() => void save()}
            loading={isSaving}
            disabled={isSaving || !isSettingsLoaded}
          />

          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}

          <Text style={styles.sectionTitle}>Dữ liệu & quyền riêng tư</Text>

          <Button
            title="Dữ liệu được dùng cho gợi ý AI"
            variant="secondary"
            onPress={() => router.push('/(app)/ai-data')}
          />

          <ProfileDataActions key={user.id} profile={profile} user={user} logout={logout} />
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.screen,
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.screen,
    gap: spacing.md,
  },
  sectionTitle: {
    marginTop: spacing.sm,
    fontFamily: fonts.bold,
    fontSize: fontSize.lg,
    color: colors.text,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  settingCopy: {
    flex: 1,
    gap: 4,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: fontSize.md,
    color: colors.text,
  },
  value: {
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    color: colors.textMuted,
  },
  description: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    lineHeight: 19,
    color: colors.textMuted,
  },
  field: {
    gap: spacing.sm,
  },
  infoField: {
    gap: 4,
    paddingVertical: spacing.xs,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
  },
  budgetCard: {
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  budgetAmount: {
    fontFamily: fonts.bold,
    fontSize: fontSize.xl,
    color: colors.text,
  },
  error: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.danger,
  },
});
