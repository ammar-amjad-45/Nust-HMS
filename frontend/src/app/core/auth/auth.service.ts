import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  Observable,
  catchError,
  finalize,
  firstValueFrom,
  map,
  of,
  shareReplay,
  tap,
} from 'rxjs';
import {
  ApiErrorResponse,
  AuthUser,
  PortalType,
  normalizeAuthUser,
  resolvePortalForUser,
} from '../models/api.models';
import {
  LoginErrorKind,
  LoginRequest,
  LoginResponseData,
  RefreshResponseData,
  SessionNoticeReason,
} from '../models/auth.models';
import { ApiClientService, RequestHeaders } from '../services/api-client.service';

export interface LoginResult {
  readonly ok: boolean;
  readonly user?: AuthUser;
  readonly errorKind?: LoginErrorKind;
  readonly errorMessage?: string;
}

const CSRF_XHR_HEADERS: RequestHeaders = {
  'X-Requested-With': 'XMLHttpRequest',
};

/**
 * Centralized authentication and session service aligned to Backend Contract 01.
 *
 * Security & Contract 01 alignment (`/api/v1/auth/*`):
 * - Access token (15-minute TTL) is held in memory only (never localStorage/sessionStorage).
 * - Refresh token (7-day TTL, rotating, HttpOnly cookie) is sent via `withCredentials: true`.
 * - Refresh (`POST /api/v1/auth/refresh`) and logout (`POST /api/v1/auth/logout`)
 *   include `X-Requested-With: XMLHttpRequest` for CSRF protection.
 * - Backend is authoritative for identity, role, portal, assignedHostelId, and permissions.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiClientService);
  private readonly router = inject(Router);

  private readonly userSignal = signal<AuthUser | null>(null);
  private readonly accessTokenSignal = signal<string | null>(null);
  private readonly sessionCheckedSignal = signal(false);
  private readonly sessionNoticeSignal = signal<SessionNoticeReason>(null);

  private sessionInitPromise: Promise<void> | null = null;
  private refreshInFlight$: Observable<boolean> | null = null;

  readonly currentUser = this.userSignal.asReadonly();
  readonly accessToken = this.accessTokenSignal.asReadonly();
  readonly isAuthenticated = computed(() => this.userSignal() !== null);
  readonly currentPortal = computed<PortalType | null>(() => {
    const user = this.userSignal();
    return user ? resolvePortalForUser(user) : null;
  });
  readonly hasConfidentialAccess = computed(
    () =>
      this.userSignal()?.role === 'admin' &&
      this.userSignal()?.confidentialComplaintsAuthorized === true,
  );
  readonly sessionChecked = this.sessionCheckedSignal.asReadonly();
  readonly sessionNotice = this.sessionNoticeSignal.asReadonly();

  /**
   * Attempts session restoration once per app lifecycle via Contract 01's
   * `POST /api/v1/auth/refresh` (with `X-Requested-With: XMLHttpRequest` + HttpOnly cookie).
   * Safe when backend is offline or unauthenticated: marks session checked without throwing.
   */
  ensureSessionInitialized(): Promise<void> {
    if (this.sessionCheckedSignal()) {
      return Promise.resolve();
    }
    if (this.sessionInitPromise) {
      return this.sessionInitPromise;
    }

    this.sessionInitPromise = firstValueFrom(
      this.refreshSession().pipe(
        finalize(() => {
          this.sessionCheckedSignal.set(true);
          this.sessionInitPromise = null;
        }),
      ),
    ).then(() => undefined);

    return this.sessionInitPromise;
  }

  /**
   * Authenticates Student (CMS ID) or Staff/Admin (username) via `POST /api/v1/auth/login`.
   * Never fabricates a successful response when the backend is unavailable.
   */
  login(identifier: string, password: string): Observable<LoginResult> {
    const payload: LoginRequest = {
      identifier: identifier.trim(),
      password,
    };

    return this.api.post<LoginResponseData, LoginRequest>('auth/login', payload).pipe(
      map((res) => {
        const user = normalizeAuthUser(res.data?.user);
        if (!user) {
          return {
            ok: false,
            errorKind: 'service' as const,
          };
        }
        this.userSignal.set(user);
        this.accessTokenSignal.set(res.data.accessToken ?? null);
        this.sessionCheckedSignal.set(true);
        this.sessionNoticeSignal.set(null);
        return { ok: true, user };
      }),
      catchError((err: ApiErrorResponse) => {
        const errorKind = this.classifyLoginError(err);
        return of<LoginResult>({
          ok: false,
          errorKind,
          errorMessage: err?.message,
        });
      }),
    );
  }

  /**
   * Single-flight refresh token rotation via `POST /api/v1/auth/refresh`
   * with `X-Requested-With: XMLHttpRequest`.
   * Clears local authentication state on failure.
   */
  refreshSession(): Observable<boolean> {
    if (this.refreshInFlight$) {
      return this.refreshInFlight$;
    }

    this.refreshInFlight$ = this.api
      .post<RefreshResponseData, Record<string, never>>('auth/refresh', {}, CSRF_XHR_HEADERS)
      .pipe(
        map((res) => {
          if (res.data?.accessToken) {
            this.accessTokenSignal.set(res.data.accessToken);
          }
          if (res.data?.user) {
            const normalizedUser = normalizeAuthUser(res.data.user);
            if (normalizedUser) {
              this.userSignal.set(normalizedUser);
            }
          }
          return Boolean(this.userSignal() || res.data?.accessToken);
        }),
        catchError(() => {
          this.userSignal.set(null);
          this.accessTokenSignal.set(null);
          return of(false);
        }),
        finalize(() => {
          this.refreshInFlight$ = null;
        }),
        shareReplay(1),
      );

    return this.refreshInFlight$;
  }

  /**
   * Changes the authenticated user's password via Contract 09 `POST /api/v1/auth/change-password`.
   * Backend revokes all active refresh tokens and clears the refresh cookie on success.
   */
  changePassword(
    currentPassword: string,
    newPassword: string,
  ): Observable<{ readonly ok: boolean; readonly error: string | null; readonly code?: string }> {
    return this.api
      .post<{ changedAt: string; sessionsRevoked: boolean }, { currentPassword: string; newPassword: string }>(
        'auth/change-password',
        { currentPassword, newPassword },
      )
      .pipe(
        map(() => ({ ok: true, error: null })),
        catchError((err: ApiErrorResponse) =>
          of({
            ok: false,
            error: err?.message || 'Unable to change password.',
            code: err?.error?.code,
          }),
        ),
      );
  }

  /**
   * Revokes server refresh session (`POST /api/v1/auth/logout` with
   * `X-Requested-With: XMLHttpRequest`) and clears local auth state.
   */
  logout(): Observable<void> {
    return this.api
      .post<null, Record<string, never>>('auth/logout', {}, CSRF_XHR_HEADERS)
      .pipe(
        catchError(() => of(null)),
        tap(() => {
          this.clearLocalState('signedout');
        }),
        map(() => undefined),
      );
  }

  /**
   * Invoked when access + refresh tokens expire or are revoked by the server.
   */
  handleSessionExpired(returnUrl?: string): void {
    this.clearLocalState('expired');
    const safeReturn =
      returnUrl && returnUrl !== '/login' && !returnUrl.startsWith('/login?')
        ? returnUrl
        : undefined;
    void this.router.navigate(['/login'], {
      queryParams: safeReturn ? { returnUrl: safeReturn } : undefined,
      replaceUrl: true,
    });
  }

  consumeSessionNotice(): SessionNoticeReason {
    const notice = this.sessionNoticeSignal();
    this.sessionNoticeSignal.set(null);
    return notice;
  }

  /**
   * Direct state setters intended strictly for unit tests or verified session hydration.
   */
  setSessionUser(user: AuthUser | null, accessToken: string | null = null): void {
    this.userSignal.set(user ? normalizeAuthUser(user) : null);
    this.accessTokenSignal.set(accessToken);
    this.sessionCheckedSignal.set(true);
  }

  clearSession(): void {
    this.clearLocalState(null);
  }

  homeRouteForUser(user: AuthUser | null = this.userSignal()): string {
    if (!user) {
      return '/login';
    }
    return `/${resolvePortalForUser(user)}/dashboard`;
  }

  /**
   * Resolves a post-login target ensuring users cannot be redirected into another portal.
   */
  resolvePostLoginUrl(user: AuthUser, returnUrl: string | null | undefined): string {
    const portal = resolvePortalForUser(user);
    const home = `/${portal}/dashboard`;
    if (!returnUrl || !returnUrl.startsWith('/')) {
      return home;
    }
    if (returnUrl.startsWith(`/${portal}/`) || returnUrl === `/${portal}`) {
      return returnUrl;
    }
    return home;
  }

  private clearLocalState(notice: SessionNoticeReason): void {
    this.userSignal.set(null);
    this.accessTokenSignal.set(null);
    this.sessionCheckedSignal.set(true);
    this.sessionNoticeSignal.set(notice);
  }

  private classifyLoginError(err: ApiErrorResponse): LoginErrorKind {
    const status = err?.statusCode;
    const code = String(err?.error?.code ?? '').toUpperCase();

    if (status === 401 || code === 'INVALID_CREDENTIALS') {
      return 'invalid';
    }
    // Contract 01 standardizes on `403 ACCOUNT_INACTIVE` for disabled/suspended accounts.
    if (code === 'ACCOUNT_INACTIVE' || status === 403 || status === 423) {
      return 'unavailable';
    }
    return 'service';
  }
}
