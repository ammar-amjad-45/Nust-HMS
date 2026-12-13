import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { StudentRoomDetails } from '../../../core/models/student.models';
import { StudentPortalService } from '../../../core/services/student-portal.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { TimelineComponent, TimelineEntry } from '../../../shared/components/timeline/timeline.component';
import { InitialsPipe } from '../../../shared/pipes/initials.pipe';
import { formatDisplayDate, formatDisplayDateTime } from '../../../shared/utilities/date-format.util';

/**
 * Student My Room module (`/student/room`).
 *
 * Finalized policy rules implemented:
 * - Strictly read-only.
 * - Displays Floor only — NEVER displays Block (not part of the approved hostel structure).
 * - Handles Not assigned, Room allocation pending, Cleared, and Allocated states cleanly.
 */
@Component({
  selector: 'app-student-room',
  imports: [
    PageHeaderComponent,
    AlertBoxComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    LoadingSkeletonComponent,
    TimelineComponent,
    InitialsPipe,
  ],
  template: `
    <app-page-header
      title="My Room"
      subtitle="Read-only. Contact your Hostel Manager about room changes."
      [crumbs]="crumbs"
    />

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live room, floor, bed, roommate, and allocation history records are unavailable in Development Preview mode."
        />
      }

      @if (loading()) {
        <div class="card card-pad">
          <app-loading-skeleton variant="card" [count]="2" />
        </div>
      } @else if (error()) {
        <section class="card">
          <app-error-state
            title="Unable to load room details"
            [message]="error()!"
            (retry)="loadRoom()"
          />
        </section>
      } @else {
        @if (room(); as r) {
          @if (r.residencyStatus === 'Cleared') {
            <section class="card">
              <app-empty-state
                icon="clipcheck"
                title="Hostel clearance completed"
                description="Your bed has been released. See Hostel Clearance for your certificate reference."
              />
            </section>
          } @else if (!r.hostelName && !r.hostelId) {
            <section class="card">
              <app-empty-state
                icon="building"
                title="No hostel assigned yet"
                description="System Admin assigns students to hostels. You will be notified, and your Hostel Manager will then allocate a room and bed."
              />
            </section>
          } @else if (!r.roomNumber || !r.bedLabel) {
            <section class="card">
              <app-empty-state
                icon="bed"
                [title]="(r.hostelName || 'Assigned hostel') + ' · room allocation pending'"
                description="Your Hostel Manager will allocate a room and bed. You can still mark nightly attendance while waiting for room allocation."
              />
            </section>
          } @else {
            <section class="card card-pad stack" aria-label="Room allocation details">
              <div class="kv">
                <div>
                  <div class="k">Hostel</div>
                  <div class="v">{{ r.hostelName }}</div>
                </div>
                <div>
                  <div class="k">Floor</div>
                  <div class="v">{{ r.floor ? 'Floor ' + r.floor : 'Not specified' }}</div>
                </div>
                <div>
                  <div class="k">Room</div>
                  <div class="v">{{ r.roomNumber }}</div>
                </div>
                <div>
                  <div class="k">Bed</div>
                  <div class="v">{{ r.bedLabel }}</div>
                </div>
                <div>
                  <div class="k">Room capacity</div>
                  <div class="v">
                    {{ r.roomCapacity ? r.roomCapacity + ' beds' : 'Not specified' }}
                  </div>
                </div>
                <div>
                  <div class="k">Allocated on</div>
                  <div class="v">{{ formatDate(r.allocatedOn) }}</div>
                </div>
                <div>
                  <div class="k">Hostel Manager</div>
                  <div class="v">{{ r.hostelManagerName || 'Assigned Hostel Manager' }}</div>
                </div>
              </div>
            </section>

            <section class="card card-pad stack" aria-labelledby="roommates-h">
              <h2 id="roommates-h">Roommates</h2>
              @if (r.roommates.length > 0) {
                <div>
                  @for (mate of r.roommates; track mate.id) {
                    <div class="list-row">
                      <span class="avatar">{{ mate.fullName | initials }}</span>
                      <div class="flex-1 min-w-0">
                        <div class="font-semibold text-[#142F50]">{{ mate.fullName }}</div>
                        <div class="help">
                          Bed {{ mate.bedLabel }}@if (mate.program) { · {{ mate.program }} }
                        </div>
                      </div>
                    </div>
                  }
                </div>
              } @else {
                <p class="muted">No roommates at the moment.</p>
              }
            </section>
          }
        } @else {
          <section class="card">
            <app-empty-state
              icon="bed"
              title="No room allocation loaded"
              description="Your hostel, floor, room, bed, and roommate details will appear here once loaded from the NUST HMS backend."
            />
          </section>
        }

        <!-- Allocation history -->
        <section class="card card-pad stack" aria-labelledby="alloc-history-h">
          <h2 id="alloc-history-h">Allocation history</h2>
          <app-timeline
            [entries]="timelineEntries()"
            emptyText="No allocation history recorded yet."
          />
        </section>
      }
    </div>
  `,
})
export class StudentRoomComponent implements OnInit {
  private readonly studentApi = inject(StudentPortalService);

  protected readonly crumbs = breadcrumbsForModule('student', '/student/room');

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly room = signal<StudentRoomDetails | null>(null);

  protected readonly timelineEntries = computed<readonly TimelineEntry[]>(() => {
    const history = this.room()?.history ?? [];
    return history.map((entry) => ({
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
    }));
  });

  ngOnInit(): void {
    void this.loadRoom();
  }

  protected async loadRoom(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const res = await this.studentApi.getMyRoom();
    this.loading.set(false);

    if (res.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.room.set(null);
      return;
    }

    if (!res.ok) {
      this.error.set(res.error);
      return;
    }

    this.room.set(res.data);
  }

  protected formatDate(iso: string | null | undefined): string {
    return formatDisplayDate(iso);
  }
}
