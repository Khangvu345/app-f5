import type { User } from './auth';

export interface AccountRequest {
  expectedUserId: string;
  expectedSession: number;
}

export type AccountSettings = Pick<User, 'displayName' | 'planType'>;

export interface AccountExport {
  user: User;
  settings: AccountSettings;
  exportedAt: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface DeleteAccountPayload {
  password: string;
  deletionSecret: string;
}
