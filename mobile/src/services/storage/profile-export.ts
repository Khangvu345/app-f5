import type { SQLiteDatabase } from 'expo-sqlite';

import type { SqlValue } from '@/types/local-storage';

export interface LocalAccountSettings {
  timezone: string;
  language: string;
  currency: string;
  notificationPrivacy: boolean;
  remindersEnabled: boolean;
  reminderTime: string;
}

const DEFAULT_SETTINGS: LocalAccountSettings = {
  timezone: 'Asia/Ho_Chi_Minh',
  language: 'vi',
  currency: 'VND',
  notificationPrivacy: true,
  remindersEnabled: true,
  reminderTime: '08:00',
};

export const SETTING_KEYS = [
  'timezone',
  'language',
  'currency',
  'notificationPrivacy',
  'remindersEnabled',
  'reminderTime',
] as const;

export async function readProfileSettings(db: SQLiteDatabase): Promise<LocalAccountSettings> {
  const rows = await db.getAllAsync<{ key: string; value: string | null }>(
    `SELECT key,value FROM profile.app_settings_local
     WHERE key IN (${SETTING_KEYS.map(() => '?').join(',')})`,
    ...SETTING_KEYS,
  );
  const values = new Map(rows.map(({ key, value }) => [key, value]));
  return {
    timezone: values.get('timezone') ?? DEFAULT_SETTINGS.timezone,
    language: values.get('language') ?? DEFAULT_SETTINGS.language,
    currency: values.get('currency') ?? DEFAULT_SETTINGS.currency,
    notificationPrivacy: values.get('notificationPrivacy') !== '0',
    remindersEnabled: values.get('remindersEnabled') !== '0',
    reminderTime: values.get('reminderTime') ?? DEFAULT_SETTINGS.reminderTime,
  };
}

export async function writeProfileSettings(
  db: SQLiteDatabase,
  settings: Partial<LocalAccountSettings>,
): Promise<void> {
  for (const key of SETTING_KEYS) {
    const value = settings[key];
    if (value !== undefined) {
      await db.runAsync(
        `INSERT INTO profile.app_settings_local(key,value) VALUES(?,?)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value`,
        key,
        typeof value === 'boolean' ? (value ? '1' : '0') : value,
      );
    }
  }
}

const RECORD_DATES = 'created_at updated_at deleted_at';

const DATA_COLUMNS = {
  recipients: `local_id name relationship relationship_detail age_group birth_day birth_month
    birth_year notes is_favourite ${RECORD_DATES}`,
  recipient_preferences: `local_id recipient_id category value polarity source confirmed_at
    is_active ${RECORD_DATES}`,
  events: `local_id anchor_recipient_id title event_type occasion_type calendar_type original_day
    original_month original_year is_lunar_leap_month recurrence_frequency leap_day_policy timezone
    start_date end_date default_budget_x100 notes ${RECORD_DATES}`,
  event_recipients: 'event_id recipient_id is_primary',
  event_occurrences: `local_id event_id anchor_recipient_id nominal_date local_date title status note
    ${RECORD_DATES}`,
  occurrence_recipients: 'occurrence_id recipient_id',
  reminder_rules: `local_id event_id days_before reminder_time enabled ${RECORD_DATES}`,
  gifts: `local_id recipient_id occurrence_id suggestion_server_id name category source status
    status_changed_at canonical_key product_url image_url estimated_amount_x100 purchased_on given_on
    follow_up_prompted_at follow_up_dismissed_at note reaction ${RECORD_DATES}`,
  budgets: `local_id scope_type scope_year occurrence_id amount_x100 currency alert_threshold_percent
    ${RECORD_DATES}`,
  expenses: `local_id gift_id occurrence_id expense_type amount_x100 currency occurred_at description
    is_counted_in_actual_spend ${RECORD_DATES}`,
  occurrence_tasks: 'local_id occurrence_id gift_id title due_on completed_at created_at',
  draft_preferences: 'id recipient_id category value polarity created_at',
} as const;

type ExportTable = keyof typeof DATA_COLUMNS;
type ExportRows = Record<string, SqlValue>[];

export interface LocalProfileExport {
  settings: LocalAccountSettings;
  data: Record<ExportTable, ExportRows>;
}

export async function readProfileExport(db: SQLiteDatabase): Promise<LocalProfileExport> {
  const tables = Object.keys(DATA_COLUMNS) as ExportTable[];
  const data = {} as LocalProfileExport['data'];
  for (const table of tables) {
    const columns = DATA_COLUMNS[table].split(/\s+/);
    const selected = columns.map((column) =>
      /(^|_)id$|_x100$/.test(column) ? `CAST(${column} AS TEXT) AS ${column}` : column,
    );
    data[table] = await db.getAllAsync(
      `SELECT ${selected.join(',')} FROM profile.${table} ORDER BY ${columns[0]}`,
    );
  }
  return { settings: await readProfileSettings(db), data };
}
