import { isRunningInExpoGo } from 'expo';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { assertActiveBudgetProfile } from '@/services/storage/budget-access';
import { budgetLevel, type BudgetSummary } from '@/types/budget';
import type { LocalProfile } from '@/types/local-storage';

function money(minor: string) {
  const digits = minor.padStart(3, '0');
  const fraction = digits.slice(-2);
  const integer = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return fraction === '00' ? integer : integer + ',' + fraction;
}

export async function sendBudgetAlert(
  profile: LocalProfile,
  summary: BudgetSummary,
  isPrivate: boolean,
) {
  const level = budgetLevel(summary);
  if (!level || !summary.budgetAmountX100) return;
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  const channelId = 'budget-alerts';
  const shouldUseChannel = Platform.OS === 'android' && !isRunningInExpoGo();
  if (shouldUseChannel) {
    await Notifications.setNotificationChannelAsync(channelId, {
      name: 'Cảnh báo ngân sách',
      importance: AndroidImportance.DEFAULT,
    });
  }
  const scope =
    summary.scope.type === 'ANNUAL' ? 'Ngân sách năm ' + summary.scope.scopeYear : 'Ngân sách dịp';
  const title = level === 2 ? 'Đã vượt ngân sách' : 'Đã chạm ngưỡng ngân sách';
  const body = isPrivate
    ? 'Mở GiftMate để xem chi tiết.'
    : `${scope} · Đã chi ${money(summary.actualSpendX100)} / ${money(summary.budgetAmountX100)} ${summary.currency} (ngưỡng ${summary.alertThresholdPercent}%).`;
  assertActiveBudgetProfile(profile);
  await Notifications.scheduleNotificationAsync({
    content: { title, body },
    trigger: shouldUseChannel ? { channelId } : null,
  });
}
