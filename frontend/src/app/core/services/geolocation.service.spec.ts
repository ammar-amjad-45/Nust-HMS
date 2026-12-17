import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { AuthService } from '../auth/auth.service';
import { DevPreviewService } from './dev-preview.service';
import {
  GPS_ACCURACY_THRESHOLD_METERS,
  GPS_MAX_ATTEMPTS_PER_SUBMISSION,
  GeolocationService,
} from './geolocation.service';

describe('GeolocationService (Finalized GPS Attendance Policy)', () => {
  let service: GeolocationService;
  let devPreview: DevPreviewService;
  let auth: AuthService;
  const originalGeoDescriptor = Object.getOwnPropertyDescriptor(navigator, 'geolocation');

  const mockGeolocation = (impl: (success: PositionCallback, error?: PositionErrorCallback) => void) => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: impl,
      },
    });
  };

  beforeEach(() => {
    window.sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', children: [] }]), provideHttpClient()],
    });
    service = TestBed.inject(GeolocationService);
    devPreview = TestBed.inject(DevPreviewService);
    auth = TestBed.inject(AuthService);
    devPreview.clearPreview();
    auth.clearSession();
    service.resetSubmissionAttempts();
  });

  afterEach(() => {
    devPreview.clearPreview();
    auth.clearSession();
    window.sessionStorage.clear();
    if (originalGeoDescriptor) {
      Object.defineProperty(navigator, 'geolocation', originalGeoDescriptor);
    }
  });

  it('blocks GPS capture in Development Preview mode without calling navigator.geolocation', async () => {
    let called = false;
    mockGeolocation(() => {
      called = true;
    });
    devPreview.enterPreview('student');

    const result = await service.captureForAttendanceSubmission();

    expect(result.ok).toBe(false);
    expect(result.failureCode).toBe('DEV_PREVIEW_BLOCKED');
    expect(called).toBe(false);
    expect(service.submissionAttemptsUsed()).toBe(0);
  });

  it('succeeds when accuracy meets the 50 m threshold', async () => {
    mockGeolocation((success) => {
      success({
        coords: {
          latitude: 33.642,
          longitude: 72.989,
          accuracy: 24,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: Date.now(),
        toJSON: () => ({}),
      });
    });

    const result = await service.captureForAttendanceSubmission();

    expect(result.ok).toBe(true);
    expect(result.accuracyMeters).toBe(24);
    expect(result.attemptNumber).toBe(1);
    expect(result.maxAttemptsPerSubmission).toBe(GPS_MAX_ATTEMPTS_PER_SUBMISSION);
  });

  it('rejects readings above 50 m and enforces 3 attempts per submission', async () => {
    mockGeolocation((success) => {
      success({
        coords: {
          latitude: 33.642,
          longitude: 72.989,
          accuracy: GPS_ACCURACY_THRESHOLD_METERS + 25,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: Date.now(),
        toJSON: () => ({}),
      });
    });

    const r1 = await service.captureForAttendanceSubmission();
    const r2 = await service.captureForAttendanceSubmission();
    const r3 = await service.captureForAttendanceSubmission();
    const r4 = await service.captureForAttendanceSubmission();

    expect(r1.ok).toBe(false);
    expect(r1.failureCode).toBe('GPS_ACCURACY_TOO_LOW');
    expect(r2.attemptNumber).toBe(2);
    expect(r3.attemptNumber).toBe(3);
    expect(r4.failureCode).toBe('MAX_ATTEMPTS_EXCEEDED');
    expect(r4.message).toContain('Hostel Manager');
  });

  it('maps permission denial without consuming submission attempts', async () => {
    mockGeolocation((_success, error) => {
      error?.({
        code: 1,
        message: 'User denied Geolocation',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      });
    });

    const result = await service.captureForAttendanceSubmission();

    expect(result.ok).toBe(false);
    expect(result.failureCode).toBe('PERMISSION_DENIED');
    expect(result.countedTowardsLimit).toBe(false);
    expect(service.submissionAttemptsUsed()).toBe(0);
  });

  it('captures preview location without consuming submission attempts and blocks preview mode', async () => {
    let called = false;
    mockGeolocation(() => {
      called = true;
    });
    devPreview.enterPreview('student');

    const blocked = await service.capturePreviewLocation();
    expect(blocked.ok).toBe(false);
    expect(blocked.failureCode).toBe('DEV_PREVIEW_BLOCKED');
    expect(called).toBe(false);

    devPreview.clearPreview();
    mockGeolocation((success) => {
      success({
        coords: {
          latitude: 33.642,
          longitude: 72.99,
          accuracy: 75,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: Date.now(),
        toJSON: () => ({}),
      });
    });

    const coarse = await service.capturePreviewLocation();
    expect(coarse.ok).toBe(true);
    expect(coarse.withinThreshold).toBe(false);
    expect(coarse.accuracyMeters).toBe(75);
    expect(service.submissionAttemptsUsed()).toBe(0);
  });
});
