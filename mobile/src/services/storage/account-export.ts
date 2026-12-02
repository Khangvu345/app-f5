import type { AccountExport } from '@/services/api/account.api';
import type { LocalProfile, SqlValue } from '@/types/local-storage';

import { withActiveProfile } from './local-storage';

const TABLES = [
  'app_settings_local',
  'recipients',
  'recipient_preferences',
  'recipient_occupations',
  'events',
  'event_recipients',
  'event_occurrences',
  'occurrence_recipients',
  'reminder_rules',
  'notification_schedules',
  'gifts',
  'budgets',
  'expenses',
  'occurrence_tasks',
  'draft_preferences',
] as const;

const EXCLUDED_COLUMNS = new Set([
  'local_notification_id',
  'pending_snooze_id',
  'pending_snooze_at',
]);
const DEVICE_SETTINGS = [
  'timezone',
  'language',
  'currency',
  'reminder_enabled',
  'reminder_time',
  'reminder_days_before',
] as const;

function quote(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export async function buildAccountExport(profile: LocalProfile, account: AccountExport) {
  const { user, settings, exportedAt } = account;
  if (typeof user.id !== 'string' || user.id !== profile.serverUserId) {
    throw new Error('Hồ sơ xuất dữ liệu không khớp với tài khoản.');
  }
  const localData = await withActiveProfile(profile, async (db) => {
    const owner = await db.getFirstAsync<{ server_user_id: string }>(
      'SELECT server_user_id FROM profile.local_profile WHERE slot=1',
    );
    if (owner?.server_user_id !== user.id) {
      throw new Error('Hồ sơ xuất dữ liệu không khớp với tài khoản.');
    }
    const result: Partial<Record<(typeof TABLES)[number], Record<string, SqlValue>[]>> = {};
    for (const table of TABLES) {
      const columns = await db.getAllAsync<{ name: string; pk: number }>(
        `PRAGMA profile.table_info(${quote(table)})`,
      );
      // CAST identifiers and amounts in SQLite, before Expo passes an INTEGER across the JS bridge.
      const selected = columns
        .filter(({ name }) => !EXCLUDED_COLUMNS.has(name))
        .map(({ name, pk }) =>
          pk > 0 || /(^|_)id$/.test(name) || name.endsWith('_x100')
            ? `CAST(${quote(name)} AS TEXT) AS ${quote(name)}`
            : quote(name),
        );
      if (selected.length === 0) continue;
      const where =
        table === 'app_settings_local'
          ? ` WHERE key IN (${DEVICE_SETTINGS.map(() => '?').join(',')})`
          : '';
      result[table] = await db.getAllAsync<Record<string, SqlValue>>(
        `SELECT ${selected.join(',')} FROM profile.${quote(table)}${where}`,
        table === 'app_settings_local' ? [...DEVICE_SETTINGS] : [],
      );
    }
    return result;
  });

  return {
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      planType: user.planType,
      role: user.role,
      status: user.status,
      canDeleteWithPassword: user.canDeleteWithPassword,
    },
    settings: { displayName: settings.displayName, planType: settings.planType },
    exportedAt,
    localData,
  };
}
