import type { LocalProfile } from './local-storage';

export interface User {
  id: string;
  email: string | null;
  displayName: string;
  planType: 'FREE' | 'PREMIUM';
  canDeleteWithPassword?: boolean;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload extends LoginPayload {
  displayName: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken?: string;
  tokenType?: 'Bearer';
  expiresIn: number;
  user: User;
}

export interface StoredSession {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  user: User;
  pendingLink: boolean;
  pendingSource: LocalProfile | null;
}
