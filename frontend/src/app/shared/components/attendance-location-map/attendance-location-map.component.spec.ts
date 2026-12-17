import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { GeolocationService } from '../../../core/services/geolocation.service';
import { AttendanceLocationMapComponent } from './attendance-location-map.component';

describe('AttendanceLocationMapComponent', () => {
  let fixture: ComponentFixture<AttendanceLocationMapComponent>;
  let geolocation: GeolocationService;
  const originalGeoDescriptor = Object.getOwnPropertyDescriptor(navigator, 'geolocation');

  const setGeolocationMock = (
    impl: (success: PositionCallback, error?: PositionErrorCallback) => void,
  ) => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: impl,
      },
    });
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AttendanceLocationMapComponent],
      providers: [provideRouter([{ path: '**', children: [] }]), provideHttpClient()],
    }).compileComponents();

    geolocation = TestBed.inject(GeolocationService);
    fixture = TestBed.createComponent(AttendanceLocationMapComponent);
  });

  afterEach(() => {
    fixture?.destroy();
    if (originalGeoDescriptor) {
      Object.defineProperty(navigator, 'geolocation', originalGeoDescriptor);
    }
  });

  it('disables locating and never calls navigator.geolocation in Development Preview mode', async () => {
    let called = false;
    setGeolocationMock(() => {
      called = true;
    });

    fixture.componentRef.setInput('previewMode', true);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Preview mode');
    expect(text).toContain('Preview mode — live location is disabled.');

    const locateBtn = fixture.nativeElement.querySelector(
      'button',
    ) as HTMLButtonElement | null;
    expect(locateBtn?.disabled).toBe(true);
    locateBtn?.click();
    await fixture.whenStable();

    expect(called).toBe(false);
  });

  it('shows Blocked status, site-settings guidance, and Retry button when permission is denied', async () => {
    setGeolocationMock((_success, error) => {
      error?.({
        code: 1,
        message: 'User denied Geolocation',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      });
    });

    fixture.detectChanges();
    const locateBtn = fixture.nativeElement.querySelector(
      'button',
    ) as HTMLButtonElement;
    expect(locateBtn.textContent).toContain('Allow location & locate me');

    locateBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Blocked');
    expect(text).toContain('address bar');
    expect(text).toContain('Retry');
    expect(geolocation.submissionAttemptsUsed()).toBe(0);
  });

  it('captures a valid GPS fix on demand, updates readout to Allowed/Refresh, and syncs external fixes', async () => {
    setGeolocationMock((success) => {
      success({
        coords: {
          latitude: 33.64215,
          longitude: 72.99012,
          accuracy: 22,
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

    fixture.detectChanges();
    const locateBtn = fixture.nativeElement.querySelector(
      'button',
    ) as HTMLButtonElement;
    locateBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    let text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Allowed');
    expect(text).toContain('Refresh location');
    expect(text).toContain('33.64215, 72.99012');
    expect(text).toContain('±22 m');
    expect(text).toContain('Within 50 m target');
    expect(geolocation.submissionAttemptsUsed()).toBe(0);

    // Sync with coarse reading pushed from Mark Attendance
    fixture.componentRef.setInput('externalFix', {
      latitude: 33.6425,
      longitude: 72.9905,
      accuracyMeters: 85,
      capturedAt: new Date(Date.now() + 5000).toISOString(),
    });
    fixture.detectChanges();

    text = fixture.nativeElement.textContent as string;
    expect(text).toContain('33.64250, 72.99050');
    expect(text).toContain('±85 m');
    expect(text).toContain('Coarse accuracy');
  });

  it('disconnects ResizeObserver and cleans up map resources on destroy', () => {
    const disconnectSpy = vi.fn();
    const observeSpy = vi.fn();
    const originalResizeObserver = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;

    class MockResizeObserver {
      observe = observeSpy;
      unobserve = vi.fn();
      disconnect = disconnectSpy;
    }

    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver;
    try {
      const cleanupFixture = TestBed.createComponent(AttendanceLocationMapComponent);
      cleanupFixture.detectChanges();
      cleanupFixture.destroy();
      expect(observeSpy).toHaveBeenCalled();
      expect(disconnectSpy).toHaveBeenCalled();
    } finally {
      (globalThis as { ResizeObserver?: unknown }).ResizeObserver = originalResizeObserver;
    }
  });
});
