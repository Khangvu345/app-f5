export interface LocalProfile {
  dbName: string;
  serverUserId: string | null;
  /** Registry key for accounts whose numeric server ID can be reused. */
  ownerKey?: string;
}

export type TrialKind = 'recipient' | 'event' | 'reminder' | 'idea';
export type SqlValue = string | number | null;
export interface LocalStatement {
  sql: string;
  params?: SqlValue[];
}
export interface GuardedWrite {
  profile: LocalProfile;
  kind: Exclude<TrialKind, 'reminder'>;
  operationId: string;
  statements: LocalStatement[];
}

export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export interface ReminderWrite {
  profile: LocalProfile;
  operationId: string;
  request: JsonValue;
  /** Mốc mới chỉ lưu cấu hình; nhận lượt ở lần đặt lịch thành công đầu tiên. */
  existingRuleId?: string;
  statements: LocalStatement[];
}

/** Implementations must use operationId as a stable OS identifier and find an existing
 * schedule before creating one, including after an interrupted call. False means the
 * OS definitively rejected the schedule; throw when the outcome is unknown. */
export interface ReminderScheduler {
  ensureScheduled(operationId: string, request: JsonValue): Promise<boolean>;
  /** Re-registers a confirmed future alarm with the same ID when the OS may have lost it. */
  restoreScheduled?(operationId: string, request: JsonValue): Promise<void>;
  /** True only after the OS schedule is known to be absent. */
  cancelScheduled(operationId: string): Promise<boolean>;
  /** Finds schedules created for these profile files before SQLite recorded them. */
  listProfileSchedules?(dbNames: readonly string[]): Promise<string[]>;
}
