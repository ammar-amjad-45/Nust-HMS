import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { ApiErrorDetails, ApiErrorResponse, ApiValidationDetail } from '../models/api.models';
import { DevPreviewService } from '../services/dev-preview.service';

const ABSOLUTE_URL_PATTERN = /^https?:\/\//i;

function normalizeErrorDetails(rawError: ApiErrorDetails | undefined): {
  readonly normalizedError?: ApiErrorDetails;
  readonly detailSummary: string | null;
} {
  if (!rawError || typeof rawError !== 'object') {
    return { normalizedError: undefined, detailSummary: null };
  }

  const rawDetails = Array.isArray(rawError.details)
    ? rawError.details.filter(
        (item): item is ApiValidationDetail =>
          Boolean(item) && typeof item === 'object' && typeof item.message === 'string',
      )
    : [];

  const fieldErrors: Record<string, string> = { ...(rawError.fieldErrors ?? {}) };
  for (const detail of rawDetails) {
    if (detail.field && !fieldErrors[detail.field]) {
      fieldErrors[detail.field] = detail.message;
    }
  }

  const detailSummary =
    rawDetails.length > 0 ? rawDetails.map((d) => d.message).join(' ') : null;

  return {
    normalizedError: {
      ...rawError,
      details: rawDetails.length > 0 ? rawDetails : rawError.details,
      fieldErrors: Object.keys(fieldErrors).length > 0 ? fieldErrors : rawError.fieldErrors,
    },
    detailSummary,
  };
}

/**
 * Normalizes API request URLs against the centralized `/api/v1` base prefix,
 * enforces `withCredentials: true`, blocks protected API calls during Development Preview,
 * and maps HTTP errors into the agreed `ApiErrorResponse` envelope.
 */
export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  const devPreview = inject(DevPreviewService);
  const auth = inject(AuthService);

  let request = req;

  if (!ABSOLUTE_URL_PATTERN.test(req.url) && !req.url.startsWith('/assets/')) {
    const base = environment.apiBaseUrl.replace(/\/$/, '');
    const normalizedPath = req.url.startsWith(base)
      ? req.url
      : `${base}/${req.url.replace(/^\//, '')}`;

    // Preview sessions must never call protected backend endpoints as authenticated users.
    const isPublicAuthCall = normalizedPath.includes('/auth/login');
    if (devPreview.isActive() && !auth.isAuthenticated() && !isPublicAuthCall) {
      const blocked: ApiErrorResponse = {
        success: false,
        message: 'Backend operations are unavailable in Development Preview mode.',
        error: { code: 'DEV_PREVIEW_BLOCKED' },
        statusCode: 0,
      };
      return throwError(() => blocked);
    }

    request = req.clone({
      url: normalizedPath,
      withCredentials: true,
    });
  }

  return next(request).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse) {
        const body = err.error as Partial<ApiErrorResponse> | null;
        const { normalizedError, detailSummary } = normalizeErrorDetails(body?.error);
        const baseMessage =
          typeof body?.message === 'string' && body.message.trim().length > 0
            ? body.message
            : err.status === 0
              ? 'Unable to reach the NUST HMS server. Check your connection and try again.'
              : 'The request could not be completed.';
        const fullMessage =
          detailSummary && !baseMessage.includes(detailSummary)
            ? `${baseMessage}: ${detailSummary}`
            : baseMessage;

        const normalized: ApiErrorResponse = {
          success: false,
          message: fullMessage,
          error: normalizedError,
          statusCode: err.status,
        };
        return throwError(() => normalized);
      }

      const fallback: ApiErrorResponse = {
        success: false,
        message: 'An unexpected error occurred.',
      };
      return throwError(() => fallback);
    }),
  );
};
