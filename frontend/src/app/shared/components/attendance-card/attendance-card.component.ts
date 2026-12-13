import { DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { AppIconComponent } from '../app-icon/app-icon.component';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';
import { StatusTone } from '../status-badge/status-map';

export type AttendanceSessionState = 'upcoming' | 'inprogress' | 'completed';

export interface AttendanceStats {
  readonly present: number;
  readonly expected: number;
  readonly gps: number;
  readonly manual: number;
}

export interface AttendanceMinorMetric {
  readonly label: string;
  readonly value: string | number;
}

/**
 * Shared container-query responsive "Tonight's attendance" card
 * reproduced from the approved HTML prototype (`js/shared/session.js` & `components.css`).
 */
@Component({
  selector: 'app-attendance-card',
  imports: [DecimalPipe, AppIconComponent, StatusBadgeComponent],
  template: `
    <section class="card att-card" [attr.aria-labelledby]="headingId()">
      <div class="att-head">
        <h2 [id]="headingId()">{{ title() }}</h2>
        <div class="att-badges">
          <app-status-badge
            [label]="sessionBadgeLabel()"
            [tone]="sessionBadgeTone()"
            [icon]="sessionBadgeIcon()"
            tooltip="Attendance session, Pakistan Standard Time (PKT)"
          />
          @if (reviewCount() > 0) {
            <app-status-badge
              [label]="'Needs Review · ' + reviewCount()"
              tone="danger"
              icon="alert"
              tooltip="Attendance exceptions needing manual verification"
            />
          } @else if (needsReview()) {
            <app-status-badge
              [label]="reviewIndicatorLabel()"
              tone="warning"
              icon="alert"
              tooltip="Review indicator: manual verification or exception review required"
            />
          }
        </div>
      </div>

      @if (context()) {
        <p class="att-context">{{ context() }}</p>
      }

      @if (stats(); as s) {
        @if (s.expected > 0) {
          <div
            class="att-metric"
            [attr.aria-label]="s.present + ' of ' + s.expected + ' expected students present, ' + percentage() + '%'"
          >
            <span class="att-count">{{ s.present | number }}</span>
            <span class="att-of">of {{ s.expected | number }} expected</span>
            <span class="att-pct">{{ percentage() }}%</span>
          </div>
          <div
            class="att-bar"
            role="progressbar"
            aria-label="Attendance"
            aria-valuemin="0"
            aria-valuemax="100"
            [attr.aria-valuenow]="percentage()"
          >
            <span class="att-bar-gps" [style.width.%]="gpsWidth()"></span>
            <span class="att-bar-man" [style.width.%]="manualWidth()"></span>
          </div>
          <dl class="att-break">
            <div>
              <dt><i class="att-key att-key-gps" aria-hidden="true"></i>GPS verified</dt>
              <dd>{{ s.gps | number }}</dd>
            </div>
            <div>
              <dt><i class="att-key att-key-man" aria-hidden="true"></i>Manually verified</dt>
              <dd>{{ s.manual | number }}</dd>
            </div>
          </dl>
        } @else {
          <p class="muted att-empty">No attendance session data is currently available.</p>
        }
      } @else {
        <ng-content />
      }

      @if (minorMetrics().length > 0) {
        <dl class="att-minor">
          @for (item of minorMetrics(); track item.label) {
            <div>
              <dt>{{ item.label }}</dt>
              <dd>{{ item.value }}</dd>
            </div>
          }
        </dl>
      }

      <p class="att-time">
        <app-icon name="clock" size="sm" />
        Session: {{ sessionWindowLabel() }}
      </p>

      <div class="att-foot">
        <ng-content select="[footer]" />
      </div>
    </section>
  `,
})
export class AttendanceCardComponent {
  readonly headingId = input<string>('att-card-heading');
  readonly title = input<string>('Tonight’s attendance');
  readonly sessionState = input<AttendanceSessionState>('upcoming');
  readonly windowStartLabel = input<string>('10:30 PM');
  readonly windowEndLabel = input<string>('11:30 PM');
  readonly reviewCount = input<number>(0);
  readonly needsReview = input<boolean>(false);
  readonly reviewIndicatorLabel = input<string>('Needs Review');
  readonly context = input<string>('');
  readonly stats = input<AttendanceStats | null>(null);
  readonly minorMetrics = input<readonly AttendanceMinorMetric[]>([]);

  protected readonly sessionWindowLabel = computed(
    () => `${this.windowStartLabel()} to ${this.windowEndLabel()} PKT`,
  );

  protected readonly sessionBadgeLabel = computed(() => {
    switch (this.sessionState()) {
      case 'inprogress':
        return `In Progress · Closes at ${this.windowEndLabel()}`;
      case 'completed':
        return `Completed · Closed at ${this.windowEndLabel()}`;
      default:
        return `Upcoming · Opens at ${this.windowStartLabel()}`;
    }
  });

  protected readonly sessionBadgeTone = computed<StatusTone>(() => {
    switch (this.sessionState()) {
      case 'inprogress':
        return 'success';
      case 'completed':
        return 'neutral';
      default:
        return 'warning';
    }
  });

  protected readonly sessionBadgeIcon = computed(() => {
    switch (this.sessionState()) {
      case 'inprogress':
        return 'activity' as const;
      case 'completed':
        return 'check' as const;
      default:
        return 'clock' as const;
    }
  });

  protected readonly percentage = computed(() => {
    const s = this.stats();
    if (!s || s.expected <= 0) {
      return 0;
    }
    return Math.round((s.present / s.expected) * 1000) / 10;
  });

  protected readonly gpsWidth = computed(() => {
    const s = this.stats();
    if (!s || s.expected <= 0) {
      return 0;
    }
    return Math.min(100, (s.gps / s.expected) * 100);
  });

  protected readonly manualWidth = computed(() => {
    const s = this.stats();
    if (!s || s.expected <= 0) {
      return 0;
    }
    return Math.min(100, (s.manual / s.expected) * 100);
  });
}
