import { AuthUser } from './api.models';

export interface LoginRequest {
  readonly identifier: string;
  readonly password: string;
}

export interface LoginResponseData {
  readonly user: AuthUser;
  readonly accessToken?: string;
  readonly expiresInSeconds?: number;
}

export interface RefreshResponseData {
  readonly user?: AuthUser;
  readonly accessToken?: string;
  readonly expiresInSeconds?: number;
}

export type SessionNoticeReason = 'expired' | 'signedout' | null;

export type LoginErrorKind = 'invalid' | 'unavailable' | 'service';
