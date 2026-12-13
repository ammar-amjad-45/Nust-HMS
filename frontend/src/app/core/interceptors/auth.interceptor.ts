import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { ApiErrorResponse } from '../models/api.models';

const AUTH_BYPASS_PATTERN = /(^|\/)auth\/(login|refresh|logout)(\?|$)/i;

function isAuthBypassUrl(url: string): boolean {
  return AUTH_BYPASS_PATTERN.test(url);
}

function withBearerToken(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  if (!token || req.headers.has('Authorization')) {
    return req;
  }
  return req.clone({
    setHeaders: { Authorization: `Bearer ${token}` },
  });
}

/**
 * Attaches in-memory access token (15-minute TTL) and performs single-flight
 * refresh rotation (`POST /api/v1/auth/refresh`) on `401 Unauthorized` responses.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const authedReq = withBearerToken(req, auth.accessToken());

  return next(authedReq).pipe(
    catchError((err: unknown) => {
      const status =
        err instanceof HttpErrorResponse
          ? err.status
          : (err as Partial<ApiErrorResponse> | null)?.statusCode;

      if (status !== 401 || isAuthBypassUrl(req.url) || !auth.isAuthenticated()) {
        return throwError(() => err);
      }

      return auth.refreshSession().pipe(
        switchMap((refreshed) => {
          if (refreshed) {
            return next(withBearerToken(req, auth.accessToken()));
          }
          auth.handleSessionExpired(router.url);
          return throwError(() => err);
        }),
      );
    }),
  );
};
