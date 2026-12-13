import { Component, effect, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AlertBoxComponent } from '../alert-box/alert-box.component';
import { FormFieldComponent } from '../form-field/form-field.component';
import { ModalDialogComponent } from '../modal-dialog/modal-dialog.component';

/**
 * Reusable Approve / Reject / Forward / Resolution modal for Manager and Admin portals.
 * Enforces mandatory remarks when rejecting, forwarding, or resolving.
 */
@Component({
  selector: 'app-decision-modal',
  imports: [ReactiveFormsModule, ModalDialogComponent, FormFieldComponent, AlertBoxComponent],
  template: `
    <app-modal-dialog
      [visible]="visible()"
      [title]="title()"
      [subtitle]="subtitle()"
      [tone]="danger() ? 'danger' : null"
      (closed)="onClose()"
    >
      <form
        id="staffDecisionForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="form"
        (ngSubmit)="onSubmit()"
      >
        @if (errorMessage()) {
          <app-alert-box
            [tone]="isPreviewError() ? 'warning' : 'danger'"
            [title]="isPreviewError() ? 'Action unavailable in Development Preview' : 'Action failed'"
            [message]="errorMessage()!"
          />
        }

        <app-form-field
          [label]="remarksLabel()"
          forId="decision-remarks"
          [required]="remarksRequired()"
          [fullWidth]="true"
          [error]="remarksError()"
        >
          <textarea
            id="decision-remarks"
            class="control"
            rows="3"
            maxlength="500"
            formControlName="remarks"
            [placeholder]="remarksPlaceholder()"
            [class.is-invalid]="!!remarksError()"
          ></textarea>
        </app-form-field>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="onClose()">
          Cancel
        </button>
        <button
          type="submit"
          form="staffDecisionForm"
          class="btn"
          [class.btn-danger]="danger()"
          [class.btn-primary]="!danger()"
          [disabled]="submitting()"
        >
          @if (submitting()) {
            <span class="spinner" aria-hidden="true"></span>
            Submitting…
          } @else {
            {{ confirmLabel() }}
          }
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class DecisionModalComponent {
  private readonly fb = inject(FormBuilder);

  readonly visible = input.required<boolean>();
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly remarksLabel = input<string>('Remarks');
  readonly remarksPlaceholder = input<string>('Enter remarks');
  readonly remarksRequired = input<boolean>(false);
  readonly confirmLabel = input<string>('Confirm');
  readonly danger = input<boolean>(false);
  readonly submitting = input<boolean>(false);
  readonly errorMessage = input<string | null>(null);
  readonly isPreviewError = input<boolean>(false);

  readonly submitted = output<string>();
  readonly closed = output<void>();

  protected readonly form = this.fb.nonNullable.group({
    remarks: ['', Validators.maxLength(500)],
  });

  constructor() {
    effect(() => {
      if (this.visible()) {
        this.form.reset({ remarks: '' });
      }
    });
  }

  protected remarksError(): string {
    const ctrl = this.form.controls.remarks;
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return 'This field is required.';
    }
    if (ctrl.hasError('maxlength')) {
      return 'Exceeds maximum allowed length.';
    }
    return '';
  }

  protected onClose(): void {
    if (this.submitting()) {
      return;
    }
    this.closed.emit();
  }

  protected onSubmit(): void {
    this.form.markAllAsTouched();
    const val = this.form.controls.remarks.value.trim();
    if (this.remarksRequired() && !val) {
      this.form.controls.remarks.setErrors({ required: true });
      return;
    }
    if (this.form.invalid) {
      return;
    }
    this.submitted.emit(val);
  }
}
