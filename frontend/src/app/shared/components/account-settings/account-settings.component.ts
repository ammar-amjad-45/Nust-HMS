import { Component, computed, inject, input, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { PortalType } from '../../../core/models/api.models';
import { PORTAL_LABEL, ROLE_LABEL } from '../../../core/models/navigation.models';
import { DevPreviewService } from '../../../core/services/dev-preview.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../alert-box/alert-box.component';
import { FormFieldComponent } from '../form-field/form-field.component';
import { BreadcrumbItem, PageHeaderComponent } from '../page-header/page-header.component';

const STRONG_PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).+$/;

function passwordsMatchValidator(group: AbstractControl): ValidationErrors | null {
  const next = group.get('newPassword')?.value;
  const confirm = group.get('confirmPassword')?.value;
  if (typeof next === 'string' && typeof confirm === 'string' && confirm.length > 0 && next !== confirm) {
    return { passwordMismatch: true };
  }
  return null;
}

/**
 * Shared Account Settings page across all three portals.
 * Displays authenticated user metadata and wires Contract 09 `POST /api/v1/auth/change-password`.
 */
@Component({
  selector: 'app-account-settings',
  imports: [ReactiveFormsModule, PageHeaderComponent, AlertBoxComponent, FormFieldComponent],
  template: `
    <app-page-header title="Account settings" [crumbs]="crumbs()" />

    <div class="stack" style="gap: 20px">
      @if (isPreviewOnly()) {
        <app-alert-box
          tone="info"
          title="Development Preview session"
          message="No live user account is signed in. Account details and password updates are disabled in Development Preview mode."
        />
      }

      <section class="card card-pad stack" aria-labelledby="acc-details-h">
        <h2 id="acc-details-h">Account</h2>
        <div class="kv">
          <div>
            <div class="k">Name</div>
            <div class="v">{{ displayName() }}</div>
          </div>
          <div>
            <div class="k">{{ identifierLabel() }}</div>
            <div class="v mono">{{ displayIdentifier() }}</div>
          </div>
          <div>
            <div class="k">Role</div>
            <div class="v">{{ displayRole() }}</div>
          </div>
          @if (portal() !== 'admin') {
            <div>
              <div class="k">Hostel</div>
              <div class="v">{{ displayHostel() }}</div>
            </div>
          }
          <div>
            <div class="k">Session mode</div>
            <div class="v">{{ sessionModeLabel() }}</div>
          </div>
        </div>
      </section>

      <section class="card card-pad stack" aria-labelledby="acc-pwd-h">
        <div>
          <h2 id="acc-pwd-h">Change password</h2>
          <p class="help m-0">
            Changing your password immediately invalidates active refresh sessions across devices and
            requires signing in again.
          </p>
        </div>

        @if (submitError()) {
          <app-alert-box
            [tone]="isPreviewOnly() ? 'warning' : 'danger'"
            [title]="isPreviewOnly() ? 'Action unavailable in Development Preview' : 'Password update failed'"
            [message]="submitError()!"
          />
        }

        <form class="stack" style="gap: 14px; max-width: 520px" [formGroup]="form" (ngSubmit)="submitPasswordChange()">
          <app-form-field
            label="Current password"
            forId="acc-cur-pwd"
            [required]="true"
            [error]="fieldError('currentPassword')"
          >
            <input
              id="acc-cur-pwd"
              type="password"
              class="control"
              autocomplete="current-password"
              formControlName="currentPassword"
              [class.is-invalid]="!!fieldError('currentPassword')"
            />
          </app-form-field>

          <app-form-field
            label="New password"
            forId="acc-new-pwd"
            [required]="true"
            helpText="At least 8 characters with uppercase, lowercase, number, and special character."
            [error]="fieldError('newPassword')"
          >
            <input
              id="acc-new-pwd"
              type="password"
              class="control"
              autocomplete="new-password"
              formControlName="newPassword"
              [class.is-invalid]="!!fieldError('newPassword')"
            />
          </app-form-field>

          <app-form-field
            label="Confirm new password"
            forId="acc-confirm-pwd"
            [required]="true"
            [error]="confirmError()"
          >
            <input
              id="acc-confirm-pwd"
              type="password"
              class="control"
              autocomplete="new-password"
              formControlName="confirmPassword"
              [class.is-invalid]="!!confirmError()"
            />
          </app-form-field>

          <div class="flex items-center gap-2 pt-1">
            <button
              type="submit"
              class="btn btn-primary"
              [disabled]="submitting() || isPreviewOnly() || !auth.isAuthenticated()"
            >
              {{ submitting() ? 'Updating...' : 'Update password' }}
            </button>
          </div>
        </form>
      </section>
    </div>
  `,
})
export class AccountSettingsComponent {
  protected readonly auth = inject(AuthService);
  private readonly devPreview = inject(DevPreviewService);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly portal = input.required<PortalType>();

  protected readonly submitting = signal(false);
  protected readonly submitError = signal<string | null>(null);

  protected readonly form = this.fb.nonNullable.group(
    {
      currentPassword: ['', [Validators.required, Validators.maxLength(128)]],
      newPassword: [
        '',
        [
          Validators.required,
          Validators.minLength(8),
          Validators.maxLength(128),
          Validators.pattern(STRONG_PASSWORD_PATTERN),
        ],
      ],
      confirmPassword: ['', [Validators.required, Validators.maxLength(128)]],
    },
    { validators: passwordsMatchValidator },
  );

  protected readonly isPreviewOnly = computed(
    () => this.devPreview.isActive() && !this.auth.isAuthenticated(),
  );

  protected readonly crumbs = computed<readonly BreadcrumbItem[]>(() => {
    const p = this.portal();
    return [
      { label: PORTAL_LABEL[p], route: `/${p}/dashboard` },
      { label: 'Account settings' },
    ];
  });

  protected readonly identifierLabel = computed(() =>
    this.portal() === 'student' ? 'CMS ID' : 'Username',
  );

  protected readonly displayName = computed(
    () =>
      this.auth.currentUser()?.fullName ??
      (this.isPreviewOnly() ? 'Development Preview' : 'Not signed in'),
  );

  protected readonly displayIdentifier = computed(
    () => this.auth.currentUser()?.username ?? 'Not available',
  );

  protected readonly displayRole = computed(() => {
    const user = this.auth.currentUser();
    if (user) {
      return ROLE_LABEL[user.role];
    }
    return this.isPreviewOnly() ? this.devPreview.previewRoleLabel() : 'Not available';
  });

  protected readonly displayHostel = computed(() => {
    const user = this.auth.currentUser();
    if (!user) {
      return 'Not available';
    }
    return user.hostelName ?? (user.assignedHostelId ? `Assigned (${user.assignedHostelId})` : 'Not assigned');
  });

  protected readonly sessionModeLabel = computed(() => {
    if (this.auth.isAuthenticated()) {
      return 'Authenticated session';
    }
    if (this.isPreviewOnly()) {
      return 'Development Preview (unauthenticated)';
    }
    return 'Not signed in';
  });

  protected fieldError(name: 'currentPassword' | 'newPassword'): string {
    const ctrl = this.form.controls[name];
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return 'This field is required.';
    }
    if (ctrl.hasError('minlength')) {
      return 'Must be at least 8 characters long.';
    }
    if (ctrl.hasError('pattern')) {
      return 'Include uppercase, lowercase, a digit, and a special character.';
    }
    return '';
  }

  protected confirmError(): string {
    const ctrl = this.form.controls.confirmPassword;
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return 'Please confirm your new password.';
    }
    if (this.form.hasError('passwordMismatch')) {
      return 'Passwords do not match.';
    }
    return '';
  }

  protected async submitPasswordChange(): Promise<void> {
    this.submitError.set(null);
    if (this.isPreviewOnly() || !this.auth.isAuthenticated()) {
      this.submitError.set('Sign in with an active session to change your password.');
      return;
    }

    this.form.markAllAsTouched();
    if (this.form.invalid) {
      return;
    }

    this.submitting.set(true);
    const res = await firstValueFrom(
      this.auth.changePassword(
        this.form.controls.currentPassword.value,
        this.form.controls.newPassword.value,
      ),
    );
    this.submitting.set(false);

    if (!res.ok) {
      this.submitError.set(res.error || 'Unable to change password.');
      return;
    }

    this.form.reset();
    this.auth.clearSession();
    this.toast.show(
      'Password updated and active sessions revoked. Please sign in with your new password.',
      'success',
      'Password changed',
    );
    void this.router.navigate(['/login'], { replaceUrl: true });
  }
}
