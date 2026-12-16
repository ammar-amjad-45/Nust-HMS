import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  HostelRoomUnit,
  PendingAllocationStudent,
  PendingAllocationsOverview,
} from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { ManagerPortalService } from '../../../core/services/manager-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import {
  SegmentedControlComponent,
  SegmentedOption,
} from '../../../shared/components/segmented-control/segmented-control.component';
import { TimelineComponent, TimelineEntry } from '../../../shared/components/timeline/timeline.component';
import { InitialsPipe } from '../../../shared/pipes/initials.pipe';
import { formatDisplayDate, formatDisplayDateTime } from '../../../shared/utilities/date-format.util';

/**
 * Manager Pending Hostel Allocations module (`/manager/allocations`).
 *
 * Authorization & integrity notes:
 * - System Admin assigns students to hostels; Manager allocates specific Floor/Room/Bed.
 * - Occupied beds are disabled in the UI as a safeguard against duplicate bed allocation;
 *   the backend authoritatively enforces unique active bed allocation.
 */
@Component({
  selector: 'app-manager-allocations',
  imports: [
    PageHeaderComponent,
    AlertBoxComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    LoadingSkeletonComponent,
    ModalDialogComponent,
    SegmentedControlComponent,
    TimelineComponent,
    InitialsPipe,
  ],
  template: `
    <app-page-header
      title="Pending Hostel Allocations"
      subtitle="Allocate rooms and beds to students assigned to your hostel by System Admin."
      [crumbs]="crumbs"
      [scopeLabel]="managerApi.hostelScopeLabel()"
    />

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live pending allocations and available room beds are not loaded in Development Preview mode."
        />
      }

      @if (loading()) {
        <div class="card card-pad">
          <app-loading-skeleton variant="card" [count]="2" />
        </div>
      } @else if (error()) {
        <section class="card">
          <app-error-state
            title="Unable to load pending allocations"
            [message]="error()!"
            (retry)="loadPending()"
          />
        </section>
      } @else {
        <!-- Pending Allocation Queue -->
        <section class="card overflow-hidden" aria-labelledby="mgr-pq-h">
          <div class="card-pad" style="padding-bottom: 8px">
            <div class="card-head">
              <h2 id="mgr-pq-h">Pending allocation queue</h2>
              <span class="nav-count" style="margin: 0">{{ pendingStudents().length }}</span>
            </div>
          </div>

          @if (pendingStudents().length > 0) {
            <div>
              @for (stu of pendingStudents(); track stu.studentId) {
                <div class="queue-item">
                  <span class="avatar">{{ stu.fullName | initials }}</span>
                  <div class="flex-1 min-w-0">
                    <div class="font-semibold text-[#142F50]">{{ stu.fullName }}</div>
                    <div class="help">
                      CMS {{ stu.cmsId }}@if (stu.program) { · {{ stu.program }} }@if (stu.semester != null) {
                        · Semester {{ stu.semester }}
                      }@if (stu.assignedOn) { · assigned {{ formatDate(stu.assignedOn) }} }
                    </div>
                  </div>
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    (click)="openAllocateModal(stu)"
                  >
                    Allocate bed
                  </button>
                </div>
              }
            </div>
          } @else {
            <div class="card-pad" style="padding-top: 0">
              <app-empty-state
                icon="check"
                title="No students waiting"
                description="Students assigned to your hostel by System Admin who need a room and bed appear here."
              />
            </div>
          }
        </section>

        <!-- Allocation History -->
        <section class="card card-pad stack" aria-labelledby="mgr-ah-h">
          <h2 id="mgr-ah-h">Allocation history</h2>
          <app-timeline
            [entries]="historyTimeline()"
            emptyText="No room allocations recorded yet."
          />
        </section>
      }
    </div>

    <!-- Allocate Room & Bed Modal -->
    <app-modal-dialog
      [visible]="allocatingStudent() !== null"
      [title]="allocatingStudent() ? 'Allocate a bed to ' + allocatingStudent()!.fullName : 'Allocate bed'"
      [wide]="true"
      (closed)="closeAllocateModal()"
    >
      @if (allocatingStudent(); as stu) {
        <p class="help m-0">
          CMS {{ stu.cmsId }}@if (stu.program) { · {{ stu.program }} }@if (stu.assignedOn) {
            · assigned {{ formatDate(stu.assignedOn) }}
          }
        </p>

        @if (allocError()) {
          <app-alert-box
            [tone]="allocIsPreview() ? 'warning' : 'danger'"
            [title]="allocIsPreview() ? 'Action unavailable in Development Preview' : 'Allocation failed'"
            [message]="allocError()!"
          />
        }

        @if (availableFloorOptions().length > 0) {
          <app-segmented-control
            ariaLabel="Floor"
            [options]="availableFloorOptions()"
            [value]="pickedFloor()"
            (valueChange)="onPickFloor($event)"
          />

          <div class="stack" style="gap: 6px">
            <h3 class="m-0">Available rooms</h3>
            <div class="rooms max-h-[240px] overflow-auto">
              @for (room of availableRoomsOnFloor(); track room.roomId) {
                <button
                  type="button"
                  class="room"
                  [attr.aria-pressed]="pickedRoomId() === room.roomId"
                  [style.border]="pickedRoomId() === room.roomId ? '2px solid var(--c-teal)' : null"
                  (click)="onPickRoom(room)"
                >
                  <strong class="text-[#142F50]">{{ room.roomNumber }}</strong>
                  <span class="help">{{ freeBedCount(room) }} free</span>
                  <span class="beds" aria-hidden="true">
                    @for (bed of room.beds; track bed.bedId) {
                      <i [class.taken]="bed.occupied"></i>
                    }
                  </span>
                </button>
              }
            </div>
          </div>

          <div class="stack" style="gap: 6px">
            <h3 class="m-0">Bed</h3>
            @if (pickedRoom(); as room) {
              <div class="seg" role="group" aria-label="Select available bed">
                @for (bed of room.beds; track bed.bedId) {
                  <button
                    type="button"
                    [disabled]="bed.occupied"
                    [attr.aria-pressed]="pickedBedId() === bed.bedId"
                    (click)="pickedBedId.set(bed.bedId)"
                  >
                    Bed {{ bed.letter }}{{ bed.occupied ? ' (taken)' : '' }}
                  </button>
                }
              </div>
              <p class="help m-0">
                Occupied beds cannot be selected. The backend enforces unique active bed allocation.
              </p>
            } @else {
              <p class="help m-0">Choose an available room above to select a free bed.</p>
            }
          </div>
        } @else {
          <app-alert-box
            tone="warning"
            title="No available beds"
            message="No unoccupied beds are currently available in this hostel."
          />
        }
      }

      <ng-container footer>
        <button
          type="button"
          class="btn btn-secondary"
          [disabled]="submitting()"
          (click)="closeAllocateModal()"
        >
          Cancel
        </button>
        <button
          type="button"
          class="btn btn-primary"
          [disabled]="submitting() || !pickedBedId()"
          (click)="confirmAllocation()"
        >
          @if (submitting()) {
            <span class="spinner" aria-hidden="true"></span>
            Allocating…
          } @else {
            Confirm allocation
          }
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class ManagerAllocationsComponent implements OnInit {
  protected readonly managerApi = inject(ManagerPortalService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('manager', '/manager/allocations');

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly overview = signal<PendingAllocationsOverview | null>(null);

  protected readonly allocatingStudent = signal<PendingAllocationStudent | null>(null);
  protected readonly pickedFloor = signal('');
  protected readonly pickedRoomId = signal<string | null>(null);
  protected readonly pickedBedId = signal<string | null>(null);
  protected readonly submitting = signal(false);
  protected readonly allocError = signal<string | null>(null);
  protected readonly allocIsPreview = signal(false);

  protected readonly pendingStudents = computed(() => this.overview()?.pendingStudents ?? []);

  protected readonly eligibleRooms = computed<readonly HostelRoomUnit[]>(() =>
    (this.overview()?.availableRooms ?? []).filter(
      (r) => !r.outOfService && r.beds.some((b) => !b.occupied),
    ),
  );

  protected readonly availableFloorOptions = computed<readonly SegmentedOption[]>(() => {
    const floors = Array.from(new Set(this.eligibleRooms().map((r) => r.floor))).sort(
      (a, b) => a - b,
    );
    return floors.map((f) => ({ value: String(f), label: `Floor ${f}` }));
  });

  protected readonly availableRoomsOnFloor = computed<readonly HostelRoomUnit[]>(() => {
    const floor = Number(this.pickedFloor());
    return this.eligibleRooms().filter((r) => r.floor === floor);
  });

  protected readonly pickedRoom = computed<HostelRoomUnit | null>(
    () => this.eligibleRooms().find((r) => r.roomId === this.pickedRoomId()) ?? null,
  );

  protected readonly historyTimeline = computed<readonly TimelineEntry[]>(() =>
    (this.overview()?.recentHistory ?? []).map((entry) => ({
      timestamp: formatDisplayDateTime(entry.timestamp),
      actor: entry.actor,
      role: entry.role,
      text: entry.action,
      note: [
        entry.fromBed ? `From ${entry.fromBed}` : null,
        entry.toBed ? `To ${entry.toBed}` : null,
        entry.note ?? null,
      ]
        .filter(Boolean)
        .join(' · '),
    })),
  );

  ngOnInit(): void {
    void this.loadPending();
  }

  protected async loadPending(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const res = await this.managerApi.getPendingAllocations();
    this.loading.set(false);

    if (res.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.overview.set(null);
      return;
    }
    if (!res.ok) {
      this.error.set(res.error);
      return;
    }
    this.overview.set(res.data);
  }

  protected openAllocateModal(student: PendingAllocationStudent): void {
    this.allocatingStudent.set(student);
    const firstFloor = this.availableFloorOptions()[0]?.value ?? '';
    this.pickedFloor.set(firstFloor);
    this.pickedRoomId.set(null);
    this.pickedBedId.set(null);
    this.allocError.set(null);
    this.allocIsPreview.set(false);
  }

  protected closeAllocateModal(): void {
    if (this.submitting()) {
      return;
    }
    this.allocatingStudent.set(null);
  }

  protected onPickFloor(floor: string): void {
    this.pickedFloor.set(floor);
    this.pickedRoomId.set(null);
    this.pickedBedId.set(null);
  }

  protected onPickRoom(room: HostelRoomUnit): void {
    this.pickedRoomId.set(room.roomId);
    this.pickedBedId.set(null);
  }

  protected freeBedCount(room: HostelRoomUnit): number {
    return room.beds.filter((b) => !b.occupied).length;
  }

  protected async confirmAllocation(): Promise<void> {
    const stu = this.allocatingStudent();
    const room = this.pickedRoom();
    const bedId = this.pickedBedId();
    if (!stu || !room || !bedId) {
      this.allocError.set('Choose an available room and free bed first.');
      return;
    }

    const bed = room.beds.find((b) => b.bedId === bedId);
    if (!bed || bed.occupied) {
      this.allocError.set('Selected bed is already occupied. Choose another free bed.');
      return;
    }

    const ok = await this.confirmDialog.confirm({
      title: 'Confirm bed allocation?',
      message: `${stu.fullName} (CMS ${stu.cmsId}) will be allocated Floor ${room.floor}, Room ${room.roomNumber}, Bed ${bed.letter}.`,
      confirmLabel: 'Allocate bed',
    });
    if (!ok) {
      return;
    }

    this.submitting.set(true);
    this.allocError.set(null);
    this.allocIsPreview.set(false);

    const res = await this.managerApi.allocateBed({
      studentId: stu.studentId,
      roomId: room.roomId,
      bedId,
    });
    this.submitting.set(false);

    if (res.isPreviewUnavailable) {
      this.allocIsPreview.set(true);
      this.allocError.set(res.error);
      return;
    }
    if (!res.ok) {
      this.allocError.set(res.error);
      return;
    }

    this.allocatingStudent.set(null);
    this.toast.show(
      `${stu.fullName} allocated Room ${room.roomNumber}, Bed ${bed.letter}.`,
      'success',
      'Bed allocated',
    );
    void this.loadPending();
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
