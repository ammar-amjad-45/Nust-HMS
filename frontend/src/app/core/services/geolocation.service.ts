import { Injectable, inject, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { AttendanceExceptionReason } from '../models/student.models';
import { DevPreviewService } from './dev-preview.service';

export const GPS_ACCURACY_THRESHOLD_METERS = 50;
export const GPS_MAX_ATTEMPTS_PER_SUBMISSION = 3;
export const GPS_REQUEST_TIMEOUT_MS = 15_000;

export type GeolocationFailureCode =
  | AttendanceExceptionReason
  | 'UNSUPPORTED'
  | 'DEV_PREVIEW_BLOCKED';

export interface GeolocationCaptureResult {
  readonly ok: boolean;
  readonly latitude?: number;
  readonly longitude?: number;
  readonly accuracyMeters?: number;
  readonly capturedAt: string;
  readonly attemptNumber: number;
  readonly maxAttemptsPerSubmission: number;
  readonly countedTowardsLimit: boolean;
  readonly failureCode?: GeolocationFailureCode;
  readonly message: string;
}

/**
 * On-demand browser Geolocation service for nightly student attendance.
 *
 * Finalized policy rules enforced here:
 * - GPS is requested ONLY when the student explicitly presses "Mark Attendance".
 * - Zero background tracking, zero `watchPosition`, zero auto-request on page load.
 * - Up to 3 GPS attempts per attendance submission (`GPS_MAX_ATTEMPTS_PER_SUBMISSION`).
 * - Accuracy threshold: 50 metres (`GPS_ACCURACY_THRESHOLD_METERS`).
 * - Never fabricates GPS outcomes in Development Preview mode.
 * - GPS failure never automatically marks a student Present or Absent;
 *   after 3 unsuccessful attempts, the student is directed to the Hostel Manager for manual verification.
 */
@Injectable({ providedIn: 'root' })
export class GeolocationService {
  private readonly devPreview = inject(DevPreviewService);
  private readonly auth = inject(AuthService);

  private readonly locatingSignal = signal(false);
  private readonly submissionAttemptsUsedSignal = signal(0);

  readonly locating = this.locatingSignal.asReadonly();
  readonly submissionAttemptsUsed = this.submissionAttemptsUsedSignal.asReadonly();

  syncAttemptsUsed(attemptsUsed: number): void {
    const normalized = Math.max(0, Math.min(GPS_MAX_ATTEMPTS_PER_SUBMISSION, Math.floor(attemptsUsed)));
    this.submissionAttemptsUsedSignal.set(normalized);
  }

  resetSubmissionAttempts(): void {
    this.submissionAttemptsUsedSignal.set(0);
  }

  /**
   * Captures a single on-demand GPS reading for an attendance submission.
   */
  async captureForAttendanceSubmission(
    options: {
      accuracyThresholdMeters?: number;
      maxAttemptsPerSubmission?: number;
    } = {},
  ): Promise<GeolocationCaptureResult> {
    const threshold = options.accuracyThresholdMeters ?? GPS_ACCURACY_THRESHOLD_METERS;
    const maxAttempts = options.maxAttemptsPerSubmission ?? GPS_MAX_ATTEMPTS_PER_SUBMISSION;
    const nowIso = new Date().toISOString();

    if (this.devPreview.isActive() && !this.auth.isAuthenticated()) {
      return {
        ok: false,
        capturedAt: nowIso,
        attemptNumber: this.submissionAttemptsUsedSignal(),
        maxAttemptsPerSubmission: maxAttempts,
        countedTowardsLimit: false,
        failureCode: 'DEV_PREVIEW_BLOCKED',
        message:
          'GPS attendance submission is unavailable in Development Preview mode. Sign in when the backend is connected.',
      };
    }

    if (this.submissionAttemptsUsedSignal() >= maxAttempts) {
      return {
        ok: false,
        capturedAt: nowIso,
        attemptNumber: maxAttempts,
        maxAttemptsPerSubmission: maxAttempts,
        countedTowardsLimit: false,
        failureCode: 'MAX_ATTEMPTS_EXCEEDED',
        message: `All ${maxAttempts} GPS attempts for this attendance submission have been used. Please contact your Hostel Manager for manual verification.`,
      };
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return {
        ok: false,
        capturedAt: nowIso,
        attemptNumber: this.submissionAttemptsUsedSignal(),
        maxAttemptsPerSubmission: maxAttempts,
        countedTowardsLimit: false,
        failureCode: 'UNSUPPORTED',
        message:
          'Location services are not supported in this browser. Contact your Hostel Manager for manual verification.',
      };
    }

    this.locatingSignal.set(true);

    try {
      const position = await this.getCurrentPositionOnce();
      const accuracy = Math.round(position.coords.accuracy);
      const nextAttempt = this.submissionAttemptsUsedSignal() + 1;
      this.submissionAttemptsUsedSignal.set(nextAttempt);

      if (accuracy > threshold) {
        const remaining = Math.max(0, maxAttempts - nextAttempt);
        return {
          ok: false,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyMeters: accuracy,
          capturedAt: new Date(position.timestamp || Date.now()).toISOString(),
          attemptNumber: nextAttempt,
          maxAttemptsPerSubmission: maxAttempts,
          countedTowardsLimit: true,
          failureCode: 'GPS_ACCURACY_TOO_LOW',
          message:
            remaining > 0
              ? `GPS accuracy (${accuracy} m) did not meet the required ${threshold} m threshold. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining for this submission.`
              : `GPS accuracy (${accuracy} m) did not meet the required ${threshold} m threshold. All ${maxAttempts} attempts for this submission are used; contact your Hostel Manager for manual verification.`,
        };
      }

      return {
        ok: true,
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracyMeters: accuracy,
        capturedAt: new Date(position.timestamp || Date.now()).toISOString(),
        attemptNumber: nextAttempt,
        maxAttemptsPerSubmission: maxAttempts,
        countedTowardsLimit: true,
        message: `Location captured with ${accuracy} m accuracy. Ready for server verification.`,
      };
    } catch (error: unknown) {
      return this.mapGeolocationError(error, maxAttempts, nowIso);
    } finally {
      this.locatingSignal.set(false);
    }
  }

  private getCurrentPositionOnce(): Promise<GeolocationPosition> {
    return new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: GPS_REQUEST_TIMEOUT_MS,
        maximumAge: 0,
      });
    });
  }

  private mapGeolocationError(
    error: unknown,
    maxAttempts: number,
    nowIso: string,
  ): GeolocationCaptureResult {
    const geoErr = error as { code?: number } | null;
    const code = geoErr?.code;

    // Code 1: PERMISSION_DENIED — no location captured; document edge case cleanly without marking absent.
    if (code === 1) {
      return {
        ok: false,
        capturedAt: nowIso,
        attemptNumber: this.submissionAttemptsUsedSignal(),
        maxAttemptsPerSubmission: maxAttempts,
        countedTowardsLimit: false,
        failureCode: 'PERMISSION_DENIED',
        message:
          'Location permission was denied. Enable location access for NUST HMS and try again, or visit your Hostel Manager for manual verification.',
      };
    }

    // Code 3: TIMEOUT — documented as pending backend attempt-consumption confirmation;
    // locally increments submission attempt count to avoid infinite retries.
    if (code === 3) {
      const nextAttempt = Math.min(maxAttempts, this.submissionAttemptsUsedSignal() + 1);
      this.submissionAttemptsUsedSignal.set(nextAttempt);
      return {
        ok: false,
        capturedAt: nowIso,
        attemptNumber: nextAttempt,
        maxAttemptsPerSubmission: maxAttempts,
        countedTowardsLimit: true,
        failureCode: 'GPS_TIMEOUT',
        message:
          nextAttempt >= maxAttempts
            ? `Location request timed out and all ${maxAttempts} attempts for this submission are used. Contact your Hostel Manager for manual verification.`
            : `Location request timed out. Move near a window or corridor and try again (${maxAttempts - nextAttempt} attempt${maxAttempts - nextAttempt === 1 ? '' : 's'} remaining).`,
      };
    }

    // Code 2 (POSITION_UNAVAILABLE) or unknown error
    const nextAttempt = Math.min(maxAttempts, this.submissionAttemptsUsedSignal() + 1);
    this.submissionAttemptsUsedSignal.set(nextAttempt);
    return {
      ok: false,
      capturedAt: nowIso,
      attemptNumber: nextAttempt,
      maxAttemptsPerSubmission: maxAttempts,
      countedTowardsLimit: true,
      failureCode: 'OTHER',
      message:
        'Unable to determine your current location. Check device location services or contact your Hostel Manager for manual verification.',
    };
  }
}
