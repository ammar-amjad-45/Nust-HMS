import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  buildGeoJsonPolygonFromCircle,
  validateGeoJsonPolygon,
} from '../../../core/mappers/contract-mappers';
import {
  AdminHostelRecord,
  GeoJsonPolygon,
} from '../../../core/models/admin.models';
import { HostelRoomUnit } from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { AdminPortalService } from '../../../core/services/admin-portal.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import {
  DataTableComponent,
  TableColumn,
  TableFilter,
} from '../../../shared/components/data-table/data-table.component';
import { FormFieldComponent } from '../../../shared/components/form-field/form-field.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import {
  SegmentedControlComponent,
  SegmentedOption,
} from '../../../shared/components/segmented-control/segmented-control.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';

const CODE_PATTERN = /^[A-Z]{1,3}$/;

/**
 * System Admin Hostel Management module (`/admin/hostels`).
 *
 * Finalized structure & safety rules:
 * - Floor, Room, and Bed ONLY — no Block field.
 * - Prevents structural edits from reducing capacity below active student allocations.
 * - Blocks deactivating a hostel that still has active residents or occupied beds.
 */
@Component({
  selector: 'app-admin-hostels',
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    DataTableComponent,
    StatusBadgeComponent,
    ModalDialogComponent,
    FormFieldComponent,
    SegmentedControlComponent,
  ],
  template: `
    <app-page-header
      title="Hostel Management"
      subtitle="Create hostels, manage Floor/Room/Bed structure, configure attendance geofences, and control hostel status."
      [crumbs]="crumbs"
    >
      <ng-container actions>
        <button type="button" class="btn btn-primary" (click)="openHostelModal(null)">
          <app-icon name="plus" />
          Create hostel
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live hostel records, room structures, and geofence coordinates are not loaded in Development Preview mode."
        />
      }

      <app-data-table
        [rows]="hostels()"
        [columns]="columns"
        [filters]="filters"
        [loading]="loading()"
        [error]="error()"
        searchPlaceholder="Search hostels by name or code"
        ariaLabel="Hostels"
        noun="hostels"
        emptyIcon="building"
        emptyTitle="No hostels loaded"
        emptyDescription="University hostels, Floor/Room/Bed layouts, and geofences appear here."
        (retry)="loadHostels()"
      >
        <ng-template #cell let-row let-col="column">
          @switch (col.key) {
            @case ('name') {
              <span class="font-medium text-[#142F50]">{{ row.name }}</span>
              <span class="sub mono">Code {{ row.code }} · {{ row.gender }}</span>
            }
            @case ('structure') {
              <span>
                {{ row.floors }} {{ row.floors === 1 ? 'floor' : 'floors' }} ·
                {{ row.totalRooms ?? (row.floors * row.roomsPerFloor) }}
                {{ (row.totalRooms ?? (row.floors * row.roomsPerFloor)) === 1 ? 'room' : 'rooms' }} ·
                {{ row.totalBeds }} {{ row.totalBeds === 1 ? 'bed' : 'beds' }}
              </span>
              @if (row.outOfServiceRoomsCount > 0) {
                <span class="sub">{{ row.outOfServiceRoomsCount }} room(s) out of service</span>
              }
            }
            @case ('occupancy') {
              <span>{{ row.occupiedBeds | number }} / {{ row.totalBeds | number }}</span>
            }
            @case ('geofence') {
              <app-status-badge
                [label]="isGeofenceConfigured(row) ? 'Configured' : 'Not set'"
                [small]="true"
              />
              @if (row.geofence?.latitude != null && row.geofence?.longitude != null) {
                <span class="sub mono">
                  {{ row.geofence.latitude!.toFixed(4) }}, {{ row.geofence.longitude!.toFixed(4) }}
                  @if (row.geofence.radiusMeters) {
                    · {{ row.geofence.radiusMeters }} m
                  }
                </span>
              } @else {
                <span class="sub">No active boundary</span>
              }
            }
            @case ('status') {
              <app-status-badge [label]="row.active ? 'Active' : 'Inactive'" [small]="true" />
            }
            @case ('actions') {
              <div class="flex flex-wrap gap-1">
                <button type="button" class="btn btn-ghost btn-sm" (click)="openHostelModal(row)">
                  Edit
                </button>
                <button type="button" class="btn btn-ghost btn-sm" (click)="openStructureModal(row)">
                  Rooms
                </button>
                <button type="button" class="btn btn-ghost btn-sm" (click)="openGeofenceModal(row)">
                  Geofence
                </button>
                <button type="button" class="btn btn-ghost btn-sm" (click)="onToggleActive(row)">
                  {{ row.active ? 'Deactivate' : 'Activate' }}
                </button>
              </div>
            }
          }
        </ng-template>
      </app-data-table>
    </div>

    <!-- Create / Edit Hostel Modal (Floor, Room, Bed only — NO Block) -->
    <app-modal-dialog
      [visible]="hostelModalOpen()"
      [title]="editingHostel() ? 'Edit ' + editingHostel()!.name : 'Create hostel'"
      subtitle="Hostel structure uses Floor, Room, and Bed only."
      [wide]="true"
      (closed)="closeHostelModal()"
    >
      <form
        id="adminHostelForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="hostelForm"
        (ngSubmit)="submitHostel()"
      >
        @if (editingHostel() && editingHostel()!.occupiedBeds > 0) {
          <app-alert-box
            tone="warning"
            title="Active allocations safeguard"
            [message]="
              'This hostel currently has ' +
              editingHostel()!.occupiedBeds +
              ' occupied bed(s). Structure dimensions cannot be reduced below existing floors, rooms, or beds while residents are allocated.'
            "
          />
        }

        @if (actionError()) {
          <app-alert-box
            [tone]="actionIsPreview() ? 'warning' : 'danger'"
            [title]="actionIsPreview() ? 'Action unavailable in Development Preview' : 'Save failed'"
            [message]="actionError()!"
          />
        }

        <div class="form-grid">
          <app-form-field
            label="Hostel code"
            forId="ah-code"
            [required]="true"
            helpText="1 to 3 capital letters (e.g. NB)."
            [error]="hostelFieldError('code')"
          >
            <input
              id="ah-code"
              type="text"
              class="control mono"
              formControlName="code"
              [readonly]="!!editingHostel()"
              placeholder="e.g. NB"
              [class.is-invalid]="!!hostelFieldError('code')"
            />
          </app-form-field>

          <app-form-field
            label="Residents"
            forId="ah-gender"
            [required]="true"
            [error]="hostelFieldError('gender')"
          >
            <select id="ah-gender" class="control" formControlName="gender">
              <option value="Boys">Boys</option>
              <option value="Girls">Girls</option>
            </select>
          </app-form-field>

          <app-form-field
            label="Hostel name"
            forId="ah-name"
            [required]="true"
            [fullWidth]="true"
            [error]="hostelFieldError('name')"
          >
            <input
              id="ah-name"
              type="text"
              class="control"
              formControlName="name"
              placeholder="Full hostel name"
              [class.is-invalid]="!!hostelFieldError('name')"
            />
          </app-form-field>

          <app-form-field
            label="Floors"
            forId="ah-floors"
            [required]="true"
            [error]="hostelFieldError('floors')"
          >
            <input
              id="ah-floors"
              type="number"
              class="control"
              min="1"
              max="9"
              formControlName="floors"
              [class.is-invalid]="!!hostelFieldError('floors')"
            />
          </app-form-field>

          <app-form-field
            label="Rooms per floor"
            forId="ah-rpf"
            [required]="true"
            [error]="hostelFieldError('roomsPerFloor')"
          >
            <input
              id="ah-rpf"
              type="number"
              class="control"
              min="1"
              max="60"
              formControlName="roomsPerFloor"
              [class.is-invalid]="!!hostelFieldError('roomsPerFloor')"
            />
          </app-form-field>

          <app-form-field
            label="Beds per room"
            forId="ah-bpr"
            [required]="true"
            [fullWidth]="true"
            [error]="hostelFieldError('bedsPerRoom')"
          >
            <input
              id="ah-bpr"
              type="number"
              class="control"
              min="1"
              max="4"
              formControlName="bedsPerRoom"
              [class.is-invalid]="!!hostelFieldError('bedsPerRoom')"
            />
          </app-form-field>
        </div>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="closeHostelModal()">
          Cancel
        </button>
        <button type="submit" form="adminHostelForm" class="btn btn-primary" [disabled]="submitting()">
          {{ editingHostel() ? 'Save changes' : 'Create hostel' }}
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Room Structure Modal -->
    <app-modal-dialog
      [visible]="structureHostel() !== null"
      [title]="structureHostel() ? structureHostel()!.name + ' structure' : 'Room structure'"
      [wide]="true"
      (closed)="structureHostel.set(null)"
    >
      @if (structureHostel(); as h) {
        <p class="help m-0">
          {{ h.floors }} floors · {{ h.roomsPerFloor }} rooms per floor · {{ h.bedsPerRoom }} beds
          per room. Select an empty room to toggle out-of-service status; occupied rooms are
          protected from being disabled.
        </p>

        <app-segmented-control
          ariaLabel="Floor"
          [options]="structureFloorOptions()"
          [value]="structureFloor()"
          (valueChange)="structureFloor.set($event)"
        />

        <div class="rooms max-h-[340px] overflow-auto">
          @for (room of structureRoomsOnFloor(); track room.roomId) {
            <button
              type="button"
              class="room"
              [class.off]="room.outOfService"
              (click)="toggleRoomService(h, room)"
            >
              <strong class="text-[#142F50]">{{ room.roomNumber }}</strong>
              <span class="beds" aria-hidden="true">
                @for (bed of room.beds; track bed.bedId) {
                  <i [class.taken]="bed.occupied"></i>
                }
              </span>
              @if (room.outOfService) {
                <span class="help">Out of service</span>
              }
            </button>
          }
        </div>
      }

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="structureHostel.set(null)">
          Close
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Geofence Modal (Contract 03 GeoJSON Polygon + Optional Centre/Radius Generator — Decision P2) -->
    <app-modal-dialog
      [visible]="geofenceHostel() !== null"
      [title]="geofenceHostel() ? geofenceHostel()!.name + ' geofence' : 'Geofence'"
      subtitle="PostGIS GeoJSON Polygon ([longitude, latitude] closed ring). Optionally generate from centre & radius."
      [wide]="true"
      (closed)="geofenceHostel.set(null)"
    >
      <form
        id="geofenceForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="geofenceForm"
        (ngSubmit)="submitGeofence()"
      >
        @if (actionError()) {
          <app-alert-box
            [tone]="actionIsPreview() ? 'warning' : 'danger'"
            [title]="actionIsPreview() ? 'Action unavailable in Development Preview' : 'Save failed'"
            [message]="actionError()!"
          />
        }

        <div class="p-3 rounded border border-border bg-surface-muted stack" style="gap: 10px">
          <div class="text-xs font-semibold uppercase tracking-wide text-muted">
            Optional centre &amp; radius polygon generator
          </div>
          <div class="form-grid">
            <app-form-field label="Centre latitude" forId="gf-lat">
              <input id="gf-lat" type="number" step="any" class="control mono" formControlName="latitude" />
            </app-form-field>

            <app-form-field label="Centre longitude" forId="gf-lng">
              <input id="gf-lng" type="number" step="any" class="control mono" formControlName="longitude" />
            </app-form-field>

            <app-form-field label="Radius (metres)" forId="gf-rad" helpText="Between 20 m and 500 m.">
              <input id="gf-rad" type="number" min="20" max="500" class="control" formControlName="radiusMeters" />
            </app-form-field>
          </div>
          <div>
            <button type="button" class="btn btn-secondary btn-sm" (click)="generatePolygonFromCircle()">
              Generate GeoJSON Polygon
            </button>
          </div>
        </div>

        <app-form-field
          label="GeoJSON Polygon boundary"
          forId="gf-poly"
          [required]="true"
          [fullWidth]="true"
          helpText="RFC 7946 Polygon with closed [longitude, latitude] ring (minimum 4 vertices)."
        >
          <textarea
            id="gf-poly"
            rows="6"
            class="control mono text-xs"
            formControlName="polygonJson"
            placeholder='{"type":"Polygon","coordinates":[[[72.989,33.6415],[72.991,33.6415],[72.991,33.643],[72.989,33.643],[72.989,33.6415]]]}'
          ></textarea>
        </app-form-field>

        <app-form-field
          label="Reason for geofence update"
          forId="gf-reason"
          [required]="true"
          [fullWidth]="true"
        >
          <input
            id="gf-reason"
            type="text"
            class="control"
            formControlName="reason"
            placeholder="e.g. Calibrated hostel boundary perimeter"
          />
        </app-form-field>

        <label class="flex items-center gap-2 text-sm text-ink cursor-pointer">
          <input type="checkbox" formControlName="isActive" />
          Geofence active for nightly GPS attendance verification
        </label>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="geofenceHostel.set(null)">
          Cancel
        </button>
        <button type="submit" form="geofenceForm" class="btn btn-primary" [disabled]="submitting()">
          Save geofence
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class AdminHostelsComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('admin', '/admin/hostels');

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly hostels = signal<readonly AdminHostelRecord[]>([]);

  protected readonly hostelModalOpen = signal(false);
  protected readonly editingHostel = signal<AdminHostelRecord | null>(null);
  protected readonly structureHostel = signal<AdminHostelRecord | null>(null);
  protected readonly structureFloor = signal('1');
  protected readonly geofenceHostel = signal<AdminHostelRecord | null>(null);

  protected readonly submitting = signal(false);
  protected readonly actionError = signal<string | null>(null);
  protected readonly actionIsPreview = signal(false);

  protected readonly hostelForm = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(CODE_PATTERN)]],
    name: ['', [Validators.required, Validators.maxLength(120)]],
    gender: ['Boys' as 'Boys' | 'Girls', Validators.required],
    floors: [3, [Validators.required, Validators.min(1), Validators.max(9)]],
    roomsPerFloor: [20, [Validators.required, Validators.min(1), Validators.max(60)]],
    bedsPerRoom: [3, [Validators.required, Validators.min(1), Validators.max(4)]],
  });

  protected readonly geofenceForm = this.fb.nonNullable.group({
    latitude: [33.6422],
    longitude: [72.9901],
    radiusMeters: [100, [Validators.min(20), Validators.max(500)]],
    polygonJson: ['', Validators.required],
    isActive: [true],
    reason: ['', [Validators.required, Validators.maxLength(240)]],
  });

  protected readonly columns: readonly TableColumn<AdminHostelRecord>[] = [
    { key: 'name', label: 'Hostel', main: true, sortable: true, value: (h) => `${h.name} ${h.code}` },
    { key: 'structure', label: 'Structure', value: (h) => `${h.floors} floors` },
    {
      key: 'occupancy',
      label: 'Occupancy',
      numeric: true,
      sortable: true,
      sortValue: (h) => h.occupiedBeds,
      value: (h) => `${h.occupiedBeds}/${h.totalBeds}`,
    },
    {
      key: 'geofence',
      label: 'Geofence',
      value: (h) => (this.isGeofenceConfigured(h) ? 'Configured' : 'Not set'),
    },
    { key: 'status', label: 'Status', sortable: true, value: (h) => (h.active ? 'Active' : 'Inactive') },
    { key: 'actions', label: 'Actions', value: () => '' },
  ];

  protected readonly filters: readonly TableFilter<AdminHostelRecord>[] = [
    {
      key: 'gender',
      label: 'Residents',
      options: [
        { value: 'Boys', label: 'Boys' },
        { value: 'Girls', label: 'Girls' },
      ],
      predicate: (row, val) => row.gender === val,
    },
    {
      key: 'status',
      label: 'Status',
      options: [
        { value: 'active', label: 'Active' },
        { value: 'inactive', label: 'Inactive' },
      ],
      predicate: (row, val) => (val === 'active' ? row.active : !row.active),
    },
  ];

  protected readonly structureFloorOptions = computed<readonly SegmentedOption[]>(() => {
    const h = this.structureHostel();
    if (!h) {
      return [];
    }
    return Array.from({ length: h.floors }, (_, i) => ({
      value: String(i + 1),
      label: `Floor ${i + 1}`,
    }));
  });

  protected readonly structureRoomsOnFloor = computed<readonly HostelRoomUnit[]>(() => {
    const h = this.structureHostel();
    const fl = Number(this.structureFloor());
    return (h?.rooms ?? []).filter((r) => r.floor === fl);
  });

  ngOnInit(): void {
    void this.loadHostels();
  }

  protected isGeofenceConfigured(hostel: AdminHostelRecord): boolean {
    return Boolean(
      hostel.geofence?.isActive ||
        hostel.geofence?.boundary?.coordinates?.[0]?.length ||
        (hostel.geofence?.latitude != null && hostel.geofence?.longitude != null),
    );
  }

  protected async loadHostels(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);
    const res = await this.adminApi.getHostels();
    this.loading.set(false);

    if (res.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.hostels.set([]);
      return;
    }
    if (!res.ok) {
      this.error.set(res.error);
      return;
    }
    this.hostels.set(res.data ?? []);
  }

  protected openHostelModal(hostel: AdminHostelRecord | null): void {
    this.editingHostel.set(hostel);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.hostelForm.reset({
      code: hostel?.code ?? '',
      name: hostel?.name ?? '',
      gender: hostel?.gender ?? 'Boys',
      floors: hostel?.floors ?? 3,
      roomsPerFloor: hostel?.roomsPerFloor ?? 20,
      bedsPerRoom: hostel?.bedsPerRoom ?? 3,
    });
    this.hostelModalOpen.set(true);
  }

  protected closeHostelModal(): void {
    if (this.submitting()) {
      return;
    }
    this.hostelModalOpen.set(false);
  }

  protected hostelFieldError(
    name: 'code' | 'name' | 'gender' | 'floors' | 'roomsPerFloor' | 'bedsPerRoom',
  ): string {
    const ctrl = this.hostelForm.controls[name];
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return 'This field is required.';
    }
    if (ctrl.hasError('pattern')) {
      return 'Use 1 to 3 capital letters (e.g. NB).';
    }
    if (ctrl.hasError('cannotShrinkOccupied')) {
      return 'Cannot reduce below current structure while students are allocated.';
    }
    if (ctrl.hasError('min') || ctrl.hasError('max')) {
      return 'Value is outside the permitted range.';
    }
    return '';
  }

  protected async submitHostel(): Promise<void> {
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.hostelForm.markAllAsTouched();

    const existing = this.editingHostel();
    if (existing && existing.occupiedBeds > 0) {
      if (Number(this.hostelForm.controls.floors.value) < existing.floors) {
        this.hostelForm.controls.floors.setErrors({ cannotShrinkOccupied: true });
        return;
      }
      if (Number(this.hostelForm.controls.roomsPerFloor.value) < existing.roomsPerFloor) {
        this.hostelForm.controls.roomsPerFloor.setErrors({ cannotShrinkOccupied: true });
        return;
      }
      if (Number(this.hostelForm.controls.bedsPerRoom.value) < existing.bedsPerRoom) {
        this.hostelForm.controls.bedsPerRoom.setErrors({ cannotShrinkOccupied: true });
        return;
      }
    }

    if (this.hostelForm.invalid) {
      return;
    }

    this.submitting.set(true);
    const res = await this.adminApi.saveHostel({
      id: existing?.id,
      code: this.hostelForm.controls.code.value.trim().toUpperCase(),
      name: this.hostelForm.controls.name.value.trim(),
      gender: this.hostelForm.controls.gender.value,
      floors: Number(this.hostelForm.controls.floors.value),
      roomsPerFloor: Number(this.hostelForm.controls.roomsPerFloor.value),
      bedsPerRoom: Number(this.hostelForm.controls.bedsPerRoom.value),
    });
    this.submitting.set(false);

    if (res.isPreviewUnavailable) {
      this.actionIsPreview.set(true);
      this.actionError.set(res.error);
      return;
    }
    if (!res.ok) {
      this.actionError.set(res.error);
      return;
    }
    this.hostelModalOpen.set(false);
    this.toast.show(
      existing ? 'Hostel updated and audited.' : 'Hostel created. Assign staff next.',
      'success',
    );
    void this.loadHostels();
  }

  protected openStructureModal(hostel: AdminHostelRecord): void {
    this.structureHostel.set(hostel);
    this.structureFloor.set('1');
  }

  protected async toggleRoomService(hostel: AdminHostelRecord, room: HostelRoomUnit): Promise<void> {
    if (!room.outOfService && room.beds.some((b) => b.occupied)) {
      this.toast.show(
        `Room ${room.roomNumber} has active occupants. Transfer or clear residents before taking it out of service.`,
        'warning',
      );
      return;
    }
    const res = await this.adminApi.toggleRoomOutOfService(
      hostel.id,
      room.roomId,
      !room.outOfService,
    );
    if (!res.ok) {
      this.toast.show(
        res.error || 'Unable to update room status.',
        res.isPreviewUnavailable ? 'warning' : 'danger',
      );
      return;
    }
    this.toast.show('Room service status updated.', 'success');
    void this.loadHostels();
  }

  protected openGeofenceModal(hostel: AdminHostelRecord): void {
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    const existingBoundary = hostel.geofence?.boundary;
    this.geofenceForm.reset({
      latitude: hostel.geofence?.latitude ?? 33.6422,
      longitude: hostel.geofence?.longitude ?? 72.9901,
      radiusMeters: hostel.geofence?.radiusMeters ?? 100,
      polygonJson: existingBoundary ? JSON.stringify(existingBoundary, null, 2) : '',
      isActive: hostel.geofence?.isActive ?? true,
      reason: '',
    });
    this.geofenceHostel.set(hostel);
  }

  protected generatePolygonFromCircle(): void {
    const lat = Number(this.geofenceForm.controls.latitude.value);
    const lng = Number(this.geofenceForm.controls.longitude.value);
    const rad = Number(this.geofenceForm.controls.radiusMeters.value);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(rad) || rad < 20 || rad > 500) {
      this.actionError.set('Enter valid latitude, longitude, and radius between 20 m and 500 m.');
      return;
    }
    this.actionError.set(null);
    const poly = buildGeoJsonPolygonFromCircle(lat, lng, rad);
    this.geofenceForm.controls.polygonJson.setValue(JSON.stringify(poly, null, 2));
  }

  protected async submitGeofence(): Promise<void> {
    const h = this.geofenceHostel();
    if (!h || this.geofenceForm.invalid) {
      this.geofenceForm.markAllAsTouched();
      this.actionError.set('Provide a valid GeoJSON Polygon boundary and update reason.');
      return;
    }
    let parsed: GeoJsonPolygon;
    try {
      parsed = JSON.parse(this.geofenceForm.controls.polygonJson.value) as GeoJsonPolygon;
    } catch {
      this.actionError.set('GeoJSON Polygon contains invalid JSON syntax.');
      return;
    }
    const validationErr = validateGeoJsonPolygon(parsed);
    if (validationErr) {
      this.actionError.set(validationErr);
      return;
    }
    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    const res = await this.adminApi.saveGeofence({
      hostelId: h.id,
      boundary: parsed,
      isActive: this.geofenceForm.controls.isActive.value,
      reason: this.geofenceForm.controls.reason.value.trim(),
    });
    this.submitting.set(false);

    if (res.isPreviewUnavailable) {
      this.actionIsPreview.set(true);
      this.actionError.set(res.error);
      return;
    }
    if (!res.ok) {
      this.actionError.set(res.error);
      return;
    }
    this.geofenceHostel.set(null);
    this.toast.show('Geofence saved and audited.', 'success');
    void this.loadHostels();
  }

  protected async onToggleActive(hostel: AdminHostelRecord): Promise<void> {
    if (hostel.active && (hostel.occupiedBeds > 0 || hostel.activeResidentsCount > 0)) {
      this.toast.show(
        `${hostel.name} has ${hostel.activeResidentsCount || hostel.occupiedBeds} active resident(s) or allocation(s). Transfer or clear residents before deactivating this hostel.`,
        'danger',
        'Deactivation blocked',
      );
      return;
    }

    const ok = await this.confirmDialog.confirm({
      title: `${hostel.active ? 'Deactivate' : 'Activate'} ${hostel.name}?`,
      message: hostel.active
        ? 'Deactivated hostels cannot receive new student assignments.'
        : 'The hostel will be enabled to accept student assignments again.',
      confirmLabel: hostel.active ? 'Deactivate' : 'Activate',
      danger: hostel.active,
    });
    if (!ok) {
      return;
    }

    const res = await this.adminApi.setHostelActive(hostel.id, !hostel.active);
    if (!res.ok) {
      this.toast.show(
        res.error || 'Unable to update hostel status.',
        res.isPreviewUnavailable ? 'warning' : 'danger',
      );
      return;
    }
    this.toast.show(
      `${hostel.name} ${hostel.active ? 'deactivated' : 'activated'}.`,
      'success',
    );
    void this.loadHostels();
  }
}
