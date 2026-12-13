import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import {
  MealFeedbackRecord,
  MealSlot,
  MessMealTiming,
  MessMenuDay,
  MessMenuOverview,
} from '../../../core/models/student.models';
import { StudentPortalService } from '../../../core/services/student-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import {
  DataTableComponent,
  TableColumn,
} from '../../../shared/components/data-table/data-table.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { FormFieldComponent } from '../../../shared/components/form-field/form-field.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import {
  formatDisplayDate,
  getTodayPktIso,
  getWeekdayNamePkt,
} from '../../../shared/utilities/date-format.util';

const RATING_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 5, label: '5 · Excellent' },
  { value: 4, label: '4 · Good' },
  { value: 3, label: '3 · Average' },
  { value: 2, label: '2 · Poor' },
  { value: 1, label: '1 · Very poor' },
];

/**
 * Student Mess Menu & Feedback module (`/student/menu`).
 * Reproduces the approved weekly menu table, meal timing chips, and meal feedback modal
 * without seeding demonstration menus or feedback records.
 */
@Component({
  selector: 'app-student-mess-menu',
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    DataTableComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    LoadingSkeletonComponent,
    ModalDialogComponent,
    FormFieldComponent,
  ],
  template: `
    <app-page-header
      title="Mess Menu"
      subtitle="Weekly menu, meal timings, and meal feedback."
      [crumbs]="crumbs"
    >
      <ng-container actions>
        <button type="button" class="btn btn-primary" (click)="openFeedbackModal()">
          <app-icon name="message" />
          Give meal feedback
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live weekly mess menu and meal feedback history are not loaded in Development Preview mode."
        />
      }

      @if (loading()) {
        <div class="card card-pad">
          <app-loading-skeleton variant="card" [count]="2" />
        </div>
      } @else if (error()) {
        <section class="card">
          <app-error-state
            title="Unable to load mess menu"
            [message]="error()!"
            (retry)="loadMenu()"
          />
        </section>
      } @else {
        <!-- Weekly Menu Card -->
        <section class="card overflow-hidden" aria-labelledby="mm-week-h">
          <div class="card-pad" style="padding-bottom: 12px">
            <div class="card-head">
              <h2 id="mm-week-h">This week’s menu</h2>
            </div>

            @if (timings().length > 0) {
              <div class="meal-times" aria-label="Meal timings">
                @for (item of timings(); track item.meal) {
                  <div class="meal-time">
                    <app-icon name="clock" size="sm" />
                    <span>
                      <strong>{{ item.meal }}</strong>
                      <span>{{ item.timeRangeLabel }}</span>
                    </span>
                  </div>
                }
              </div>
            }
          </div>

          @if (weeklyMenu().length > 0) {
            <div
              class="table-wrap"
              style="border: 0; border-top: 1px solid var(--c-divider); border-radius: 0"
            >
              <table class="hms-table table-cards menu-table" aria-label="Weekly mess menu">
                <thead>
                  <tr>
                    <th scope="col" style="width: 16%">Day</th>
                    <th scope="col">
                      Breakfast
                      @if (timingFor('Breakfast'); as t) {
                        <span class="th-sub">{{ t }}</span>
                      }
                    </th>
                    <th scope="col">
                      Lunch
                      @if (timingFor('Lunch'); as t) {
                        <span class="th-sub">{{ t }}</span>
                      }
                    </th>
                    <th scope="col">
                      Dinner
                      @if (timingFor('Dinner'); as t) {
                        <span class="th-sub">{{ t }}</span>
                      }
                    </th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of weeklyMenu(); track row.dayOfWeek) {
                    <tr [class.is-today]="row.dayOfWeek === todayWeekday">
                      <th scope="row" class="cell-main" data-l="Day">
                        {{ row.dayOfWeek }}
                        @if (row.dayOfWeek === todayWeekday) {
                          <span class="badge badge-sm t-info ml-1">Today</span>
                        }
                      </th>
                      <td [attr.data-l]="mealColLabel('Breakfast')">{{ row.breakfast }}</td>
                      <td [attr.data-l]="mealColLabel('Lunch')">{{ row.lunch }}</td>
                      <td [attr.data-l]="mealColLabel('Dinner')">{{ row.dinner }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else {
            <div style="border-top: 1px solid var(--c-divider)">
              <app-empty-state
                icon="calendar"
                title="Weekly mess menu not published yet"
                description="Once the hostel mess schedule is published on the backend, daily Breakfast, Lunch, and Dinner items will appear here."
              />
            </div>
          }
        </section>

        <!-- My Meal Feedback -->
        <section class="stack" style="gap: 8px" aria-labelledby="mf-h">
          <div>
            <h2 id="mf-h">My meal feedback</h2>
            <p class="help">Ratings are shared with the hostel mess committee.</p>
          </div>

          <app-data-table
            [rows]="myFeedback()"
            [columns]="feedbackColumns"
            [searchable]="false"
            [compact]="true"
            ariaLabel="My meal feedback"
            noun="entries"
            emptyIcon="message"
            emptyTitle="No feedback yet"
            emptyDescription="Rate a meal to help the mess committee improve the menu."
          >
            <ng-template #cell let-row let-col="column">
              @switch (col.key) {
                @case ('date') {
                  <span>{{ formatDateWeekday(row.date) }}</span>
                }
                @case ('meal') {
                  <span>{{ row.meal }}</span>
                }
                @case ('rating') {
                  <span
                    class="text-[#B45309]"
                    [attr.aria-label]="row.rating + ' out of 5'"
                  >
                    {{ starsFor(row.rating) }}
                  </span>
                }
                @case ('comment') {
                  <span>{{ row.comment || 'None' }}</span>
                }
              }
            </ng-template>
          </app-data-table>
        </section>
      }
    </div>

    <!-- Meal Feedback Modal -->
    <app-modal-dialog
      [visible]="feedbackModalOpen()"
      title="Give meal feedback"
      (closed)="closeFeedbackModal()"
    >
      <form
        id="mealFeedbackForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="feedbackForm"
        (ngSubmit)="submitFeedback()"
      >
        @if (submitError()) {
          <app-alert-box
            [tone]="submitIsPreview() ? 'warning' : 'danger'"
            [title]="submitIsPreview() ? 'Action unavailable in Development Preview' : 'Submission failed'"
            [message]="submitError()!"
          />
        }

        <div class="form-grid">
          <app-form-field
            label="Date"
            forId="fb-date"
            [required]="true"
            [error]="fieldError('date')"
          >
            <input
              id="fb-date"
              type="date"
              class="control"
              [max]="todayIso"
              formControlName="date"
              [class.is-invalid]="!!fieldError('date')"
            />
          </app-form-field>

          <app-form-field
            label="Meal"
            forId="fb-meal"
            [required]="true"
            [error]="fieldError('meal')"
          >
            <select
              id="fb-meal"
              class="control"
              formControlName="meal"
              [class.is-invalid]="!!fieldError('meal')"
            >
              <option value="Breakfast">Breakfast</option>
              <option value="Lunch">Lunch</option>
              <option value="Dinner">Dinner</option>
            </select>
          </app-form-field>

          <app-form-field
            label="Rating"
            [required]="true"
            [fullWidth]="true"
            [error]="fieldError('rating')"
          >
            <div class="stack" style="gap: 6px" role="radiogroup" aria-label="Meal rating">
              @for (opt of ratingOptions; track opt.value) {
                <label class="flex items-center gap-2 text-[14px] text-[#142F50] cursor-pointer">
                  <input
                    type="radio"
                    name="rating"
                    [value]="opt.value"
                    formControlName="rating"
                  />
                  <span>{{ opt.label }}</span>
                </label>
              }
            </div>
          </app-form-field>

          <app-form-field
            label="Comment (optional)"
            forId="fb-comment"
            [fullWidth]="true"
          >
            <textarea
              id="fb-comment"
              class="control"
              rows="3"
              formControlName="comment"
              placeholder="Share constructive notes about food quality, portion, or hygiene"
            ></textarea>
          </app-form-field>
        </div>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="closeFeedbackModal()">
          Cancel
        </button>
        <button
          type="submit"
          form="mealFeedbackForm"
          class="btn btn-primary"
          [disabled]="submitting()"
        >
          @if (submitting()) {
            <span class="spinner" aria-hidden="true"></span>
            Sending…
          } @else {
            Send feedback
          }
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class StudentMessMenuComponent implements OnInit {
  private readonly studentApi = inject(StudentPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('student', '/student/menu');
  protected readonly todayIso = getTodayPktIso();
  protected readonly todayWeekday = getWeekdayNamePkt();
  protected readonly ratingOptions = RATING_OPTIONS;

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly overview = signal<MessMenuOverview | null>(null);

  protected readonly feedbackModalOpen = signal(false);
  protected readonly submitting = signal(false);
  protected readonly submitError = signal<string | null>(null);
  protected readonly submitIsPreview = signal(false);

  protected readonly timings = computed<readonly MessMealTiming[]>(
    () => this.overview()?.timings ?? [],
  );
  protected readonly weeklyMenu = computed<readonly MessMenuDay[]>(
    () => this.overview()?.weeklyMenu ?? [],
  );
  protected readonly myFeedback = computed<readonly MealFeedbackRecord[]>(
    () => this.overview()?.myFeedback ?? [],
  );

  protected readonly feedbackForm = this.fb.nonNullable.group({
    date: [this.todayIso, Validators.required],
    meal: ['Lunch' as MealSlot, Validators.required],
    rating: [5, [Validators.required, Validators.min(1), Validators.max(5)]],
    comment: ['', Validators.maxLength(400)],
  });

  protected readonly feedbackColumns: readonly TableColumn<MealFeedbackRecord>[] = [
    { key: 'date', label: 'Date', main: true, value: (f) => formatDisplayDate(f.date) },
    { key: 'meal', label: 'Meal', value: (f) => f.meal },
    { key: 'rating', label: 'Rating', value: (f) => `${f.rating}/5` },
    { key: 'comment', label: 'Comment', value: (f) => f.comment || 'None' },
  ];

  ngOnInit(): void {
    void this.loadMenu();
  }

  protected async loadMenu(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const res = await this.studentApi.getMessMenu();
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

  protected openFeedbackModal(): void {
    this.submitError.set(null);
    this.submitIsPreview.set(false);
    this.feedbackForm.reset({
      date: this.todayIso,
      meal: 'Lunch',
      rating: 5,
      comment: '',
    });
    this.feedbackModalOpen.set(true);
  }

  protected closeFeedbackModal(): void {
    if (this.submitting()) {
      return;
    }
    this.feedbackModalOpen.set(false);
  }

  protected fieldError(name: 'date' | 'meal' | 'rating'): string {
    const ctrl = this.feedbackForm.controls[name];
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return 'This field is required.';
    }
    if (ctrl.hasError('futureDate')) {
      return 'Meal date cannot be in the future.';
    }
    return '';
  }

  protected async submitFeedback(): Promise<void> {
    this.submitError.set(null);
    this.submitIsPreview.set(false);
    this.feedbackForm.markAllAsTouched();

    if (this.feedbackForm.controls.date.value > this.todayIso) {
      this.feedbackForm.controls.date.setErrors({ futureDate: true });
      return;
    }

    if (this.feedbackForm.invalid) {
      return;
    }

    this.submitting.set(true);
    const res = await this.studentApi.submitMealFeedback({
      date: this.feedbackForm.controls.date.value,
      meal: this.feedbackForm.controls.meal.value,
      rating: Number(this.feedbackForm.controls.rating.value),
      comment: this.feedbackForm.controls.comment.value.trim() || undefined,
    });
    this.submitting.set(false);

    if (res.isPreviewUnavailable) {
      this.submitIsPreview.set(true);
      this.submitError.set(res.error);
      return;
    }

    if (!res.ok) {
      this.submitError.set(res.error);
      return;
    }

    if (res.data) {
      const created = res.data;
      this.overview.update((cur) =>
        cur ? { ...cur, myFeedback: [created, ...cur.myFeedback] } : cur,
      );
    }

    this.feedbackModalOpen.set(false);
    this.toast.show('Thank you. Your meal feedback has been recorded.', 'success');
  }

  protected timingFor(meal: MealSlot): string {
    return this.timings().find((t) => t.meal === meal)?.timeRangeLabel ?? '';
  }

  protected mealColLabel(meal: MealSlot): string {
    const t = this.timingFor(meal);
    return t ? `${meal} (${t})` : meal;
  }

  protected starsFor(rating: number): string {
    const clamped = Math.max(0, Math.min(5, Math.round(rating)));
    return '★'.repeat(clamped) + '☆'.repeat(5 - clamped);
  }

  protected formatDateWeekday(iso: string): string {
    return formatDisplayDate(iso, { weekday: true });
  }
}
