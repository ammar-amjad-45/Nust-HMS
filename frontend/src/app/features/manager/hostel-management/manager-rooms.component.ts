import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  HostelRoomUnit,
  HostelStructureOverview,
} from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { ManagerPortalService } from '../../../core/services/manager-portal.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import {
  SegmentedControlComponent,
  SegmentedOption,
} from '../../../shared/components/segmented-control/segmented-control.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { formatDisplayDate } from '../../../shared/utilities/date-format.util';

/**
 * Manager Hostel & Room Management module (`/manager/rooms`).
 * Strictly read-only floor/room/bed visual grid (Floor only — no Block).
 * Hostel structural edits belong to System Admin.
 */
@Component({
  selector: 'app-manager-rooms',
  imports: [
    DecimalPipe,
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    SegmentedControlComponent,
    StatusBadgeComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    LoadingSkeletonComponent,
    ModalDialogComponent,
  ],
  template: `
    <app-page-header
      title="Hostel & Room Management"
      subtitle="Read-only floor, room, and bed occupancy overview for your assigned hostel."
      [crumbs]="crumbs"
      [scopeLabel]="scopeLabel()"
    />

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live hostel floor, room, and bed occupancy records are not loaded in Development Preview mode."
        />
      }

      @if (loading()) {
        <div class="card card-pad">
          <app-loading-skeleton variant="card" [count]="3" />
        </div>
      } @else if (error()) {
        <section class="card">
          <app-error-state
            title="Unable to load hostel structure"
            [message]="error()!"
            (retry)="loadStructure()"
          />
        </section>
      } @else {
        <!-- Summary KPI strip -->
        <div class="hms-grid">
          <div class="card stat">
            <span class="k">Hostel</span>
            <span class="v text">{{ structure()?.hostelName || 'Not loaded' }}</span>
            <span class="help">
              @if (structure(); as st) {
                {{ st.gender ? st.gender + ' · ' : '' }}{{ st.totalFloors }} floor{{
                  st.totalFloors === 1 ? '' : 's'
                }}@if (st.roomsPerFloor) { · {{ st.roomsPerFloor }} rooms per floor }
              } @else {
                Structure managed by System Admin
              }
            </span>
          </div>

          <div class="card stat">
            <span class="k">Beds</span>
            <span class="v">{{ structure() ? (structure()!.totalBeds | number) : '—' }}</span>
            @if (structure()?.bedsPerRoom) {
              <span class="help">{{ structure()!.bedsPerRoom }} per room</span>
            }
          </div>

          <div class="card stat">
            <span class="k">Occupied</span>
            <span class="v">{{ structure() ? (structure()!.occupiedBeds | number) : '—' }}</span>
          </div>

          <div class="card stat">
            <span class="k">Available</span>
            <span class="v">{{ structure() ? (structure()!.availableBeds | number) : '—' }}</span>
          </div>
        </div>

        <!-- Floor Room Grid -->
        <section class="card card-pad stack" aria-label="Rooms by floor">
          <div class="card-head">
            @if (floorOptions().length > 0) {
              <app-segmented-control
                ariaLabel="Floor"
                [options]="floorOptions()"
                [value]="selectedFloor()"
                (valueChange)="selectedFloor.set($event)"
              />
            } @else {
              <h2>Rooms by floor</h2>
            }

            <div class="legend" aria-label="Bed occupancy legend">
              <span><i style="background: var(--c-blue)"></i>Occupied bed</span>
              <span><i style="background: var(--ok-bd)"></i>Available bed</span>
            </div>
          </div>

          @if (roomsOnSelectedFloor().length > 0) {
            <div class="rooms">
              @for (room of roomsOnSelectedFloor(); track room.roomId) {
                <button
                  type="button"
                  class="room"
                  [class.off]="room.outOfService"
                  [attr.aria-label]="roomAriaLabel(room)"
                  (click)="selectedRoom.set(room)"
                >
                  <strong class="text-[#142F50]">{{ room.roomNumber }}</strong>
                  <span class="beds" aria-hidden="true">
                    @for (bed of room.beds; track bed.bedId) {
                      <i [class.taken]="bed.occupied"></i>
                    }
                  </span>
                </button>
              }
            </div>
          } @else {
            <app-empty-state
              icon="building"
              title="No room layout loaded"
              description="Floor, room, and bed availability for your assigned hostel appear here once loaded from the backend."
            />
          }
        </section>
      }
    </div>

    <!-- Room Occupancy Detail Modal -->
    <app-modal-dialog
      [visible]="selectedRoom() !== null"
      [title]="selectedRoom() ? 'Room ' + selectedRoom()!.roomNumber : 'Room details'"
      (closed)="selectedRoom.set(null)"
    >
      @if (selectedRoom(); as room) {
        <div class="flex flex-wrap items-center gap-2">
          @if (room.outOfService) {
            <app-status-badge label="Out of service" tone="neutral" />
          } @else {
            <app-status-badge
              [label]="occupiedCount(room) + ' of ' + room.beds.length + ' occupied'"
              [tone]="occupiedCount(room) === room.beds.length ? 'info' : 'success'"
            />
          }
          <span class="help">Floor {{ room.floor }}</span>
        </div>

        <div>
          @for (bed of room.beds; track bed.bedId) {
            <div class="list-row">
              <span class="hub-icon">
                <app-icon name="bed" />
              </span>
              <div class="flex-1 min-w-0">
                <div class="font-semibold text-[#142F50]">Bed {{ bed.letter }}</div>
                <div class="help">
                  @if (bed.occupant; as occ) {
                    {{ occ.fullName }} · CMS {{ occ.cmsId }}@if (occ.allocatedOn) {
                      · since {{ formatDate(occ.allocatedOn) }}
                    }
                  } @else if (room.outOfService) {
                    Out of service
                  } @else {
                    Available
                  }
                </div>
              </div>
            </div>
          }
        </div>

        <p class="help m-0">Hostel structural changes are made by System Admin.</p>
      }

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="selectedRoom.set(null)">
          Close
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class ManagerRoomsComponent implements OnInit {
  private readonly managerApi = inject(ManagerPortalService);

  protected readonly crumbs = breadcrumbsForModule('manager', '/manager/rooms');

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly structure = signal<HostelStructureOverview | null>(null);
  protected readonly selectedFloor = signal('1');
  protected readonly selectedRoom = signal<HostelRoomUnit | null>(null);

  protected readonly scopeLabel = computed(
    () => this.structure()?.hostelName || this.managerApi.hostelScopeLabel(),
  );

  protected readonly floorOptions = computed<readonly SegmentedOption[]>(() => {
    const count = this.structure()?.totalFloors ?? 0;
    return Array.from({ length: count }, (_, i) => ({
      value: String(i + 1),
      label: `Floor ${i + 1}`,
    }));
  });

  protected readonly roomsOnSelectedFloor = computed<readonly HostelRoomUnit[]>(() => {
    const floorNum = Number(this.selectedFloor());
    return (this.structure()?.rooms ?? []).filter((r) => r.floor === floorNum);
  });

  ngOnInit(): void {
    void this.loadStructure();
  }

  protected async loadStructure(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const res = await this.managerApi.getHostelStructure();
    this.loading.set(false);

    if (res.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.structure.set(null);
      return;
    }
    if (!res.ok) {
      this.error.set(res.error);
      return;
    }
    this.structure.set(res.data);
    this.selectedFloor.set('1');
  }

  protected occupiedCount(room: HostelRoomUnit): number {
    return room.beds.filter((b) => b.occupied).length;
  }

  protected roomAriaLabel(room: HostelRoomUnit): string {
    return `Room ${room.roomNumber}, ${this.occupiedCount(room)} of ${room.beds.length} beds occupied${room.outOfService ? ', out of service' : ''}`;
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
