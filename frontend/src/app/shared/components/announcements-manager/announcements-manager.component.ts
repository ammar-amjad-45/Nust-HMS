import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  ManagedAnnouncement,
  SaveAnnouncementPayload,
} from '../../../core/models/manager.models';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { formatDisplayDate, formatDisplayDateTime, getTodayPktIso } from '../../utilities/date-format.util';
import { AlertBoxComponent } from '../alert-box/alert-box.component';
import {
  DataTableComponent,
  TableColumn,
  TableFilter,
} from '../data-table/data-table.component';
import { FormFieldComponent } from '../form-field/form-field.component';
import { ModalDialogComponent } from '../modal-dialog/modal-dialog.component';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';

export interface AnnouncementHostelOption {
  readonly id: string;
  readonly name: string;
}

/**
 * Shared Announcements CRUD & detail management table used by both
 * Manager/Caretaker (own hostel only; university-wide read-only) and System Admin (all scopes).
 */
@Component({
  selector: 'app-announcements-manager',
  imports: [
    ReactiveFormsModule,
    AlertBoxComponent,
    DataTableComponent,
    StatusBadgeComponent,
    ModalDialogComponent,
    FormFieldComponent,
  ],
  template: `
    <app-data-table
      [rows]="announcements()"
      [columns]="columns"
      [filters]="filters"
      [loading]="loading()"
      [error]="error()"
      searchPlaceholder="Search announcements"
      ariaLabel="Announcements"
      noun="announcements"
      emptyIcon="megaphone"
      emptyTitle="No announcements yet"
      emptyDescription="Published and scheduled announcements appear here."
      (retry)="retry.emit()"
    >
      <ng-template #cell let-row let-col="column">
        @switch (col.key) {
          @case ('title') {
            <div class="flex flex-wrap items-center gap-1.5">
              <button type="button" class="row-btn" (click)="selectedAnnouncement.set(row)">
                {{ row.title }}
              </button>
              @if (row.important) {
                <app-status-badge label="Important" tone="warning" [small]="true" />
              }
            </div>
            <span class="sub">{{ row.authorName }}</span>
          }
          @case ('scope') {
            <span>
              {{ row.scope === 'university' ? 'University-wide' : (row.hostelName || 'Assigned hostel') }}
            </span>
          }
          @case ('publishAt') {
            <span>{{ formatDate(row.publishAt) }}</span>
          }
          @case ('expiresAt') {
            <span>{{ row.expiresAt ? formatDate(row.expiresAt) : 'No expiry' }}</span>
          }
          @case ('state') {
            <app-status-badge [label]="row.state" [small]="true" />
          }
          @case ('read') {
            @if (row.readCount != null && row.audienceCount != null) {
              <span>
                {{ row.readCount }} <span class="help">/ {{ row.audienceCount }}</span>
              </span>
            } @else {
              <span class="help">—</span>
            }
          }
          @case ('actions') {
            @if (row.editable) {
              <div class="flex flex-wrap gap-1">
                <button type="button" class="btn btn-ghost btn-sm" (click)="openEdit(row)">
                  Edit
                </button>
                <button
                  type="button"
                  class="btn btn-ghost-danger btn-sm"
                  (click)="onConfirmDelete(row)"
                >
                  Delete
                </button>
              </div>
            } @else {
              <span class="help">Read-only</span>
            }
          }
        }
      </ng-template>
    </app-data-table>

    <!-- Create / Edit Modal -->
    <app-modal-dialog
      [visible]="editorOpen()"
      [title]="editingId() ? 'Edit announcement' : 'New announcement'"
      [subtitle]="editorSubtitle()"
      [wide]="true"
      (closed)="closeEditor()"
    >
      <form
        id="announcementEditorForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="form"
        (ngSubmit)="onSave()"
      >
        @if (saveError()) {
          <app-alert-box
            [tone]="saveIsPreview() ? 'warning' : 'danger'"
            [title]="saveIsPreview() ? 'Action unavailable in Development Preview' : 'Unable to save announcement'"
            [message]="saveError()!"
          />
        }

        <div class="form-grid">
          <app-form-field
            label="Title"
            forId="ann-title"
            [required]="true"
            [fullWidth]="true"
            [error]="fieldError('title')"
          >
            <input
              id="ann-title"
              type="text"
              class="control"
              maxlength="120"
              formControlName="title"
              placeholder="Announcement title"
              [class.is-invalid]="!!fieldError('title')"
            />
          </app-form-field>

          <app-form-field
            label="Message"
            forId="ann-body"
            [required]="true"
            [fullWidth]="true"
            [error]="fieldError('body')"
          >
            <textarea
              id="ann-body"
              class="control"
              rows="4"
              maxlength="1000"
              formControlName="body"
              placeholder="Write the announcement details"
              [class.is-invalid]="!!fieldError('body')"
            ></textarea>
          </app-form-field>

          @if (allowScopeSelection()) {
            <app-form-field
              label="Audience"
              forId="ann-scope"
              [required]="true"
              [error]="fieldError('scope')"
            >
              <select id="ann-scope" class="control" formControlName="scope">
                <option value="university">University-wide</option>
                <option value="hostel">One hostel</option>
              </select>
            </app-form-field>

            @if (form.controls.scope.value === 'hostel') {
              <app-form-field
                label="Target hostel"
                forId="ann-hostel"
                [required]="true"
                [error]="fieldError('hostelId')"
              >
                <select
                  id="ann-hostel"
                  class="control"
                  formControlName="hostelId"
                  [class.is-invalid]="!!fieldError('hostelId')"
                >
                  <option value="">Select hostel</option>
                  @for (h of hostelOptions(); track h.id) {
                    <option [value]="h.id">{{ h.name }}</option>
                  }
                </select>
              </app-form-field>
            }
          }

          <app-form-field
            label="Publish date"
            forId="ann-pub"
            [required]="true"
            helpText="A future date schedules the announcement."
            [error]="fieldError('publishDate')"
          >
            <input
              id="ann-pub"
              type="date"
              class="control"
              formControlName="publishDate"
              [class.is-invalid]="!!fieldError('publishDate')"
            />
          </app-form-field>

          <app-form-field
            label="Expiry date (optional)"
            forId="ann-exp"
            [error]="fieldError('expiresDate')"
          >
            <input
              id="ann-exp"
              type="date"
              class="control"
              formControlName="expiresDate"
              [class.is-invalid]="!!fieldError('expiresDate')"
            />
          </app-form-field>

          <div class="full">
            <label class="flex items-start gap-2.5 text-[14px] text-[#142F50] cursor-pointer">
              <input type="checkbox" formControlName="important" class="mt-1" />
              <span>Mark as important (highlighted first on student dashboards)</span>
            </label>
          </div>
        </div>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="saving()" (click)="closeEditor()">
          Cancel
        </button>
        <button
          type="submit"
          form="announcementEditorForm"
          class="btn btn-primary"
          [disabled]="saving()"
        >
          @if (saving()) {
            <span class="spinner" aria-hidden="true"></span>
            Saving…
          } @else {
            {{ editingId() ? 'Save changes' : 'Publish announcement' }}
          }
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Announcement Detail Modal -->
    <app-modal-dialog
      [visible]="selectedAnnouncement() !== null"
      [title]="selectedAnnouncement()?.title ?? 'Announcement'"
      [wide]="true"
      (closed)="selectedAnnouncement.set(null)"
    >
      @if (selectedAnnouncement(); as ann) {
        <div class="flex flex-wrap gap-2">
          <app-status-badge [label]="ann.state" />
          @if (ann.important) {
            <app-status-badge label="Important" tone="warning" />
          }
        </div>
        <p class="text-[14px] leading-6 m-0">{{ ann.body }}</p>
        <div class="kv">
          <div>
            <div class="k">Audience</div>
            <div class="v">
              {{ ann.scope === 'university' ? 'University-wide' : (ann.hostelName || 'Assigned hostel') }}
            </div>
          </div>
          <div>
            <div class="k">Published by</div>
            <div class="v">{{ ann.authorName }}</div>
          </div>
          <div>
            <div class="k">Publish date</div>
            <div class="v">{{ formatDateTime(ann.publishAt) }}</div>
          </div>
          <div>
            <div class="k">Expires</div>
            <div class="v">{{ ann.expiresAt ? formatDate(ann.expiresAt) : 'No expiry' }}</div>
          </div>
          <div>
            <div class="k">In-app audience</div>
            <div class="v">
              {{ ann.audienceCount != null ? ann.audienceCount + ' students' : 'Not available' }}
            </div>
          </div>
          <div>
            <div class="k">Read count</div>
            <div class="v">{{ ann.readCount != null ? ann.readCount : 'Not available' }}</div>
          </div>
        </div>
      }

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="selectedAnnouncement.set(null)">
          Close
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class AnnouncementsManagerComponent {
  private readonly fb = inject(FormBuilder);
  private readonly confirmDialog = inject(ConfirmDialogService);

  readonly announcements = input<readonly ManagedAnnouncement[]>([]);
  readonly loading = input<boolean>(false);
  readonly error = input<string | null>(null);
  readonly allowScopeSelection = input<boolean>(false);
  readonly hostelOptions = input<readonly AnnouncementHostelOption[]>([]);
  readonly saving = input<boolean>(false);
  readonly saveError = input<string | null>(null);
  readonly saveIsPreview = input<boolean>(false);

  readonly retry = output<void>();
  readonly saveRequested = output<SaveAnnouncementPayload>();
  readonly deleteRequested = output<ManagedAnnouncement>();

  protected readonly todayIso = getTodayPktIso();
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly selectedAnnouncement = signal<ManagedAnnouncement | null>(null);

  protected readonly editorSubtitle = computed(() =>
    this.allowScopeSelection()
      ? 'Publish university-wide or single-hostel announcements.'
      : 'Published strictly to residents of your assigned hostel (in-app only).',
  );

  protected readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(120)]],
    body: ['', [Validators.required, Validators.maxLength(1000)]],
    scope: ['hostel' as 'university' | 'hostel', Validators.required],
    hostelId: [''],
    publishDate: [this.todayIso, Validators.required],
    expiresDate: [''],
    important: [false],
  });

  protected readonly columns: readonly TableColumn<ManagedAnnouncement>[] = [
    { key: 'title', label: 'Announcement', main: true, value: (a) => `${a.title} ${a.authorName}` },
    {
      key: 'scope',
      label: 'Audience',
      value: (a) => (a.scope === 'university' ? 'University-wide' : a.hostelName || 'Hostel'),
    },
    {
      key: 'publishAt',
      label: 'Publish',
      sortable: true,
      sortValue: (a) => a.publishAt,
      value: (a) => formatDisplayDate(a.publishAt),
    },
    {
      key: 'expiresAt',
      label: 'Expires',
      sortable: true,
      sortValue: (a) => a.expiresAt || '9999-12-31',
      value: (a) => (a.expiresAt ? formatDisplayDate(a.expiresAt) : 'No expiry'),
    },
    { key: 'state', label: 'State', sortable: true, value: (a) => a.state },
    { key: 'read', label: 'Read', numeric: true, value: (a) => String(a.readCount ?? 0) },
    { key: 'actions', label: 'Actions', value: () => '' },
  ];

  protected readonly filters: readonly TableFilter<ManagedAnnouncement>[] = [
    {
      key: 'scope',
      label: 'Scope',
      options: [
        { value: 'university', label: 'University-wide' },
        { value: 'hostel', label: 'Hostel' },
      ],
      predicate: (row, selected) => row.scope === selected,
    },
    {
      key: 'state',
      label: 'State',
      options: [
        { value: 'Published', label: 'Published' },
        { value: 'Scheduled', label: 'Scheduled' },
        { value: 'Expired', label: 'Expired' },
      ],
      predicate: (row, selected) => row.state === selected,
    },
  ];

  openCreate(): void {
    this.editingId.set(null);
    this.form.reset({
      title: '',
      body: '',
      scope: this.allowScopeSelection() ? 'university' : 'hostel',
      hostelId: '',
      publishDate: this.todayIso,
      expiresDate: '',
      important: false,
    });
    this.editorOpen.set(true);
  }

  openEdit(announcement: ManagedAnnouncement): void {
    this.editingId.set(announcement.id);
    this.form.reset({
      title: announcement.title,
      body: announcement.body,
      scope: announcement.scope,
      hostelId: announcement.hostelId ?? '',
      publishDate: announcement.publishAt.slice(0, 10),
      expiresDate: announcement.expiresAt ? announcement.expiresAt.slice(0, 10) : '',
      important: announcement.important,
    });
    this.editorOpen.set(true);
  }

  closeEditor(): void {
    if (this.saving()) {
      return;
    }
    this.editorOpen.set(false);
  }

  protected fieldError(
    name: 'title' | 'body' | 'scope' | 'hostelId' | 'publishDate' | 'expiresDate',
  ): string {
    const ctrl = this.form.controls[name];
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return 'This field is required.';
    }
    if (ctrl.hasError('expiryOrder')) {
      return 'Expiry date must be on or after the publish date.';
    }
    if (ctrl.hasError('maxlength')) {
      return 'Exceeds maximum allowed length.';
    }
    return '';
  }

  protected onSave(): void {
    this.form.markAllAsTouched();
    const scope = this.allowScopeSelection() ? this.form.controls.scope.value : 'hostel';
    const hostelId = this.form.controls.hostelId.value;
    const pub = this.form.controls.publishDate.value;
    const exp = this.form.controls.expiresDate.value;

    if (this.allowScopeSelection() && scope === 'hostel' && !hostelId) {
      this.form.controls.hostelId.setErrors({ required: true });
      return;
    }
    if (exp && pub && exp < pub) {
      this.form.controls.expiresDate.setErrors({ expiryOrder: true });
      return;
    }
    if (this.form.invalid) {
      return;
    }

    this.saveRequested.emit({
      id: this.editingId() ?? undefined,
      title: this.form.controls.title.value.trim(),
      body: this.form.controls.body.value.trim(),
      scope,
      hostelId: scope === 'hostel' ? hostelId || null : null,
      important: this.form.controls.important.value,
      publishAt: `${pub}T08:00:00`,
      expiresAt: exp || null,
    });
  }

  protected async onConfirmDelete(announcement: ManagedAnnouncement): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Delete announcement?',
      message: `“${announcement.title}” will be removed for students. This cannot be undone.`,
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      danger: true,
    });
    if (confirmed) {
      this.deleteRequested.emit(announcement);
    }
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }

  protected formatDateTime(iso: string): string {
    return formatDisplayDateTime(iso);
  }
}
