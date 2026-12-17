import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import * as L from 'leaflet';
import {
  AttendanceMapFix,
  StudentHostelGeofence,
} from '../../../core/models/student.models';
import {
  GPS_ACCURACY_THRESHOLD_METERS,
  GeolocationService,
} from '../../../core/services/geolocation.service';
import { formatDisplayTimePkt } from '../../utilities/date-format.util';
import { AlertBoxComponent } from '../alert-box/alert-box.component';
import { AppIconComponent } from '../app-icon/app-icon.component';
import { IconName } from '../app-icon/icon-paths';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';
import { StatusTone } from '../status-badge/status-map';

export type LocationPermissionUiState =
  | 'not_requested'
  | 'allowed'
  | 'blocked'
  | 'unavailable'
  | 'preview';

const NUST_CAMPUS_CENTER: L.LatLngTuple = [33.642, 72.99];
const NUST_CAMPUS_ZOOM = 15;

const PERMISSION_BADGE_MAP: Readonly<
  Record<
    LocationPermissionUiState,
    { label: string; tone: StatusTone; icon: IconName }
  >
> = {
  not_requested: { label: 'Not requested', tone: 'neutral', icon: 'info' },
  allowed: { label: 'Allowed', tone: 'success', icon: 'check' },
  blocked: { label: 'Blocked', tone: 'danger', icon: 'alert' },
  unavailable: { label: 'Unavailable', tone: 'warning', icon: 'wifioff' },
  preview: { label: 'Preview mode', tone: 'info', icon: 'info' },
};

/**
 * Interactive Leaflet location preview card for Student Attendance (`/student/attendance`).
 *
 * Strict privacy & stability guarantees:
 * - Zero `watchPosition` or automatic GPS requests on mount; location is requested ONLY when
 *   the student clicks "Allow location & locate me" / "Refresh location" or "Mark Attendance".
 * - Isolates Leaflet panes (`isolation: isolate`, `z-0`) so map controls never overlap navbar/modals.
 * - Uses inline SVG `L.divIcon` markers (no broken `marker-icon.png` relative paths).
 * - Cleans up `ResizeObserver`, `PermissionStatus.onchange`, and `map.remove()` on destroy.
 */
@Component({
  selector: 'app-attendance-location-map',
  imports: [AppIconComponent, StatusBadgeComponent, AlertBoxComponent],
  template: `
    <section class="card card-pad stack" aria-labelledby="att-loc-map-h">
      <div class="card-head">
        <div class="min-w-0">
          <h2 id="att-loc-map-h">Your Location</h2>
          <p class="help">Preview device GPS position before marking attendance.</p>
        </div>
        <app-status-badge
          [label]="permissionBadge().label"
          [tone]="permissionBadge().tone"
          [icon]="permissionBadge().icon"
          [small]="true"
          tooltip="Browser geolocation permission status"
        />
      </div>

      <!-- Explicit on-demand trigger -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          [disabled]="previewMode() || geolocation.locating() || permissionState() === 'unavailable'"
          (click)="onLocateClick()"
        >
          @if (geolocation.locating() && locatingLocally()) {
            <span class="spinner" aria-hidden="true"></span>
            Locating…
          } @else {
            <app-icon [name]="displayedFix() ? 'refresh' : 'pin'" size="sm" />
            {{ displayedFix() ? 'Refresh location' : 'Allow location & locate me' }}
          }
        </button>

        @if (geofence(); as fence) {
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="help">Boundary: {{ fence.hostelName }}</span>
            @if (displayedFix()) {
              <div class="flex items-center gap-1" role="group" aria-label="Map framing controls">
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  style="min-height: 26px; padding: 2px 8px; font-size: 11px"
                  (click)="setFrameMode('both')"
                >
                  Fit both
                </button>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  style="min-height: 26px; padding: 2px 8px; font-size: 11px"
                  (click)="setFrameMode('hostel')"
                >
                  Hostel
                </button>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  style="min-height: 26px; padding: 2px 8px; font-size: 11px"
                  (click)="setFrameMode('fix')"
                >
                  My pin
                </button>
              </div>
            }
          </div>
        }
      </div>

      <!-- Isolated Leaflet map viewport -->
      <div
        class="relative z-0 w-full h-[240px] rounded-lg border border-[#d6dfe8] bg-[#eef3f7] overflow-hidden"
        style="isolation: isolate"
      >
        <div
          #mapContainer
          class="w-full h-full"
          role="region"
          aria-label="Hostel location preview map"
        ></div>
      </div>

      @if (tileLoadError()) {
        <p class="help">
          <app-icon name="info" size="sm" />
          Map street tiles could not be loaded (offline or blocked). GPS verification and Mark
          Attendance still work normally.
        </p>
      }

      @if (previewMode()) {
        <app-alert-box
          tone="info"
          title="Preview mode — live location is disabled."
          message="Showing NUST H-12 campus overview only. Sign in to preview your device GPS reading."
        />
      } @else if (permissionState() === 'blocked') {
        <div class="stack" style="gap: 8px">
          <app-alert-box
            tone="danger"
            title="Location access is blocked"
            message="Open the site-settings or lock icon next to your browser address bar, set Location to Allow for NUST HMS, and click Retry."
          />
          <div>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              [disabled]="geolocation.locating()"
              (click)="onLocateClick()"
            >
              <app-icon name="refresh" size="sm" />
              Retry
            </button>
          </div>
        </div>
      } @else if (displayedFix(); as fix) {
        <div
          class="rounded-lg border border-[#dce4ec] bg-[#f8fafc] px-3 py-2.5 flex flex-col gap-1.5 text-[12px]"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-medium text-[#142F50] mono">
              {{ formatCoord(fix.latitude) }}, {{ formatCoord(fix.longitude) }}
            </span>
            <span
              class="font-semibold"
              [style.color]="isWithinTarget(fix) ? 'var(--ok-fg)' : 'var(--warn-fg)'"
            >
              ±{{ fix.accuracyMeters }} m ·
              {{
                isWithinTarget(fix)
                  ? 'Within ' + accuracyThresholdMeters() + ' m target'
                  : 'Coarse accuracy — move near a window or corridor and retry'
              }}
            </span>
          </div>
          <div class="help flex flex-wrap items-center justify-between gap-2">
            <span>Captured {{ formatCapturedAt(fix.capturedAt) }}</span>
            <span>Radius shown on map</span>
          </div>
        </div>
      } @else if (errorMessage()) {
        <app-alert-box
          tone="warning"
          title="Could not capture location"
          [message]="errorMessage()!"
        />
      } @else {
        <p class="help">
          Allow location access to see where your device is picking before marking attendance.
        </p>
      }
    </section>
  `,
})
export class AttendanceLocationMapComponent implements OnInit, AfterViewInit {
  private readonly ngZone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly geolocation = inject(GeolocationService);

  private readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('mapContainer');

  readonly previewMode = input<boolean>(false);
  readonly accuracyThresholdMeters = input<number>(GPS_ACCURACY_THRESHOLD_METERS);
  readonly geofence = input<StudentHostelGeofence | null>(null);
  readonly externalFix = input<AttendanceMapFix | null>(null);
  readonly externalPermissionBlocked = input<boolean>(false);

  readonly fixUpdated = output<AttendanceMapFix>();

  private readonly permissionSignal = signal<LocationPermissionUiState>('not_requested');
  private readonly localFix = signal<AttendanceMapFix | null>(null);
  private readonly frameMode = signal<'both' | 'hostel' | 'fix'>('both');
  protected readonly locatingLocally = signal(false);
  protected readonly tileLoadError = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly permissionState = computed<LocationPermissionUiState>(() => {
    if (this.previewMode()) {
      return 'preview';
    }
    return this.permissionSignal();
  });

  protected readonly permissionBadge = computed(
    () => PERMISSION_BADGE_MAP[this.permissionState()],
  );

  protected readonly displayedFix = computed<AttendanceMapFix | null>(() => {
    if (this.previewMode()) {
      return null;
    }
    const ext = this.externalFix();
    const loc = this.localFix();
    if (ext && loc) {
      return ext.capturedAt >= loc.capturedAt ? ext : loc;
    }
    return ext ?? loc;
  });

  private map: L.Map | null = null;
  private geofencePolygon: L.Polygon | null = null;
  private userMarker: L.Marker | null = null;
  private accuracyCircle: L.Circle | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private rafId: number | null = null;
  private reframeTimerId: ReturnType<typeof setTimeout> | null = null;
  private permissionStatus: PermissionStatus | null = null;

  constructor() {
    effect(() => {
      if (this.externalPermissionBlocked() && !this.previewMode()) {
        this.permissionSignal.set('blocked');
      } else if (this.externalFix() && !this.previewMode()) {
        this.permissionSignal.set('allowed');
      }
    });

    effect(() => {
      const fix = this.displayedFix();
      const fence = this.geofence();
      const threshold = this.accuracyThresholdMeters();
      const isPreview = this.previewMode();
      if (!this.map) {
        return;
      }
      this.ngZone.runOutsideAngular(() => {
        this.syncLayers(isPreview ? null : fix, fence, threshold, isPreview);
      });
    });

    this.destroyRef.onDestroy(() => {
      if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.reframeTimerId !== null) {
        clearTimeout(this.reframeTimerId);
        this.reframeTimerId = null;
      }
      if (this.resizeObserver) {
        this.resizeObserver.disconnect();
        this.resizeObserver = null;
      }
      if (this.permissionStatus) {
        this.permissionStatus.onchange = null;
        this.permissionStatus = null;
      }
      if (this.map) {
        try {
          this.map.remove();
        } catch {
          // Ignore teardown errors in minimal DOM environments
        }
        this.map = null;
        this.geofencePolygon = null;
        this.userMarker = null;
        this.accuracyCircle = null;
      }
    });
  }

  ngOnInit(): void {
    void this.detectPermissionState();
  }

  ngAfterViewInit(): void {
    if (typeof window === 'undefined') {
      return;
    }
    const el = this.mapContainer()?.nativeElement;
    if (!el) {
      return;
    }
    this.ngZone.runOutsideAngular(() => {
      this.initMap(el);
    });
  }

  protected async onLocateClick(): Promise<void> {
    if (this.previewMode() || this.geolocation.locating()) {
      return;
    }
    this.errorMessage.set(null);
    this.locatingLocally.set(true);
    const result = await this.geolocation.capturePreviewLocation({
      accuracyThresholdMeters: this.accuracyThresholdMeters(),
    });
    this.locatingLocally.set(false);

    if (
      result.ok &&
      result.latitude != null &&
      result.longitude != null &&
      result.accuracyMeters != null
    ) {
      this.permissionSignal.set('allowed');
      const fix: AttendanceMapFix = {
        latitude: result.latitude,
        longitude: result.longitude,
        accuracyMeters: result.accuracyMeters,
        capturedAt: result.capturedAt,
      };
      this.localFix.set(fix);
      this.fixUpdated.emit(fix);
      return;
    }

    if (result.failureCode === 'PERMISSION_DENIED') {
      this.permissionSignal.set('blocked');
      return;
    }
    if (result.failureCode === 'UNSUPPORTED') {
      this.permissionSignal.set('unavailable');
      this.errorMessage.set(result.message);
      return;
    }
    if (result.failureCode === 'DEV_PREVIEW_BLOCKED') {
      return;
    }
    this.errorMessage.set(result.message);
  }

  protected isWithinTarget(fix: AttendanceMapFix): boolean {
    return fix.accuracyMeters <= this.accuracyThresholdMeters();
  }

  protected setFrameMode(mode: 'both' | 'hostel' | 'fix'): void {
    this.frameMode.set(mode);
    if (!this.map) {
      return;
    }
    this.ngZone.runOutsideAngular(() => {
      this.recomputeLayoutAndFraming();
    });
  }

  protected formatCoord(value: number): string {
    return value.toFixed(5);
  }

  protected formatCapturedAt(iso: string): string {
    return formatDisplayTimePkt(iso);
  }

  private async detectPermissionState(): Promise<void> {
    if (this.previewMode()) {
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.permissionSignal.set('unavailable');
      return;
    }
    try {
      const permissionsApi = navigator.permissions;
      if (!permissionsApi?.query) {
        return;
      }
      const status = await permissionsApi.query({
        name: 'geolocation' as PermissionName,
      });
      this.permissionStatus = status;
      this.applyBrowserPermissionState(status.state);
      status.onchange = () => {
        this.ngZone.run(() => {
          this.applyBrowserPermissionState(status.state);
        });
      };
    } catch {
      // Browsers or test runners without geolocation permissions query keep 'not_requested'
    }
  }

  private applyBrowserPermissionState(state: PermissionState): void {
    if (state === 'granted') {
      this.permissionSignal.set('allowed');
    } else if (state === 'denied') {
      this.permissionSignal.set('blocked');
    } else {
      this.permissionSignal.set('not_requested');
    }
  }

  private initMap(container: HTMLDivElement): void {
    try {
      const map = L.map(container, {
        center: NUST_CAMPUS_CENTER,
        zoom: NUST_CAMPUS_ZOOM,
        zoomControl: true,
        attributionControl: true,
      });

      const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      });
      tiles.on('tileerror', () => {
        this.ngZone.run(() => {
          this.tileLoadError.set(true);
        });
      });
      tiles.addTo(map);
      this.map = map;

      this.syncLayers(
        this.previewMode() ? null : this.displayedFix(),
        this.geofence(),
        this.accuracyThresholdMeters(),
        this.previewMode(),
      );

      if (typeof requestAnimationFrame === 'function') {
        this.rafId = requestAnimationFrame(() => {
          this.recomputeLayoutAndFraming();
        });
      }

      this.reframeTimerId = setTimeout(() => {
        this.reframeTimerId = null;
        this.recomputeLayoutAndFraming();
      }, 160);

      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => {
          this.recomputeLayoutAndFraming();
        });
        this.resizeObserver.observe(container);
      }
    } catch {
      // Ignore Leaflet canvas/layout errors in headless test runners
      this.map = null;
    }
  }

  private recomputeLayoutAndFraming(): void {
    const map = this.map;
    if (!map) {
      return;
    }
    try {
      map.invalidateSize({ animate: false });
      this.applyViewportFraming(map);
    } catch {
      // Ignore layout computation failures in minimal DOM runners
    }
  }

  private syncLayers(
    fix: AttendanceMapFix | null,
    fence: StudentHostelGeofence | null,
    thresholdMeters: number,
    isPreview: boolean,
  ): void {
    const map = this.map;
    if (!map) {
      return;
    }

    if (this.geofencePolygon) {
      this.geofencePolygon.remove();
      this.geofencePolygon = null;
    }
    if (this.userMarker) {
      this.userMarker.remove();
      this.userMarker = null;
    }
    if (this.accuracyCircle) {
      this.accuracyCircle.remove();
      this.accuracyCircle = null;
    }

    if (fence && fence.coordinates.length > 0) {
      // Convert GeoJSON [longitude, latitude] -> Leaflet [latitude, longitude]
      const latLngRings: L.LatLngExpression[][] = fence.coordinates.map((ring) =>
        ring.map(([lng, lat]) => [lat, lng] as L.LatLngTuple),
      );
      if (latLngRings[0] && latLngRings[0].length >= 3) {
        this.geofencePolygon = L.polygon(latLngRings, {
          color: '#075580',
          weight: 2.5,
          opacity: 0.95,
          dashArray: '6 4',
          fillColor: '#0B7A88',
          fillOpacity: 0.16,
        }).addTo(map);
        if (fence.hostelName) {
          this.geofencePolygon.bindTooltip(`${fence.hostelName} boundary`);
        }
      }
    }

    if (!isPreview && fix) {
      const withinTarget = fix.accuracyMeters <= thresholdMeters;
      const strokeColor = withinTarget ? '#0F766E' : '#B45309';
      const fillColor = withinTarget ? '#075580' : '#D97706';

      this.accuracyCircle = L.circle([fix.latitude, fix.longitude], {
        radius: Math.max(1, fix.accuracyMeters),
        color: strokeColor,
        weight: 1.5,
        fillColor,
        fillOpacity: 0.14,
      }).addTo(map);

      this.userMarker = L.marker([fix.latitude, fix.longitude], {
        icon: this.createSvgPinIcon(fillColor),
      })
        .addTo(map)
        .bindTooltip(`Your reading (±${fix.accuracyMeters} m)`);
    }

    try {
      map.invalidateSize({ animate: false });
      this.applyViewportFraming(map);
    } catch {
      // Ignore layout computation failures in minimal DOM runners
    }
  }

  private applyViewportFraming(map: L.Map): void {
    const mode = this.frameMode();
    const fenceBounds = this.geofencePolygon?.getBounds();
    const fixBounds =
      this.accuracyCircle?.getBounds() ??
      (this.userMarker ? L.latLngBounds([this.userMarker.getLatLng()]) : undefined);

    let targetBounds: L.LatLngBounds | null = null;
    if (mode === 'hostel' && fenceBounds?.isValid()) {
      targetBounds = fenceBounds;
    } else if (mode === 'fix' && fixBounds?.isValid()) {
      targetBounds = fixBounds;
    } else if (fenceBounds?.isValid() && fixBounds?.isValid()) {
      targetBounds = L.latLngBounds(
        fenceBounds.getSouthWest(),
        fenceBounds.getNorthEast(),
      ).extend(fixBounds);
    } else if (fenceBounds?.isValid()) {
      targetBounds = fenceBounds;
    } else if (fixBounds?.isValid()) {
      targetBounds = fixBounds;
    }

    if (targetBounds && targetBounds.isValid()) {
      map.fitBounds(targetBounds, {
        padding: [28, 28],
        maxZoom: 17,
        animate: false,
      });
    } else {
      map.setView(NUST_CAMPUS_CENTER, NUST_CAMPUS_ZOOM, { animate: false });
    }
  }

  private createSvgPinIcon(color: string): L.DivIcon {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="28" height="36" viewBox="0 0 28 36" fill="none">
        <path d="M14 2C7.925 2 3 6.925 3 13c0 7.7 9.4 18.9 10.22 19.86a1.02 1.02 0 0 0 1.56 0C15.6 31.9 25 20.7 25 13c0-6.075-4.925-11-11-11Z" fill="${color}" stroke="#FFFFFF" stroke-width="2"/>
        <circle cx="14" cy="13" r="4.5" fill="#FFFFFF"/>
      </svg>
    `.trim();
    return L.divIcon({
      html: svg,
      className: '',
      iconSize: [28, 36],
      iconAnchor: [14, 34],
      tooltipAnchor: [0, -30],
    });
  }
}
