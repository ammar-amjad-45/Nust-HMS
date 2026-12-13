import {
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../core/auth/auth.service';
import { LoginErrorKind, SessionNoticeReason } from '../../../core/models/auth.models';
import { PortalType } from '../../../core/models/api.models';
import { DevPreviewService } from '../../../core/services/dev-preview.service';
import { LayoutService } from '../../../core/services/layout.service';
import { AlertBoxComponent, AlertTone } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import { IconName } from '../../../shared/components/app-icon/icon-paths';

type BannerKind = LoginErrorKind | Exclude<SessionNoticeReason, null>;

interface BannerConfig {
  readonly tone: AlertTone;
  readonly icon: IconName;
  readonly text: string;
}

const BANNER_MESSAGES: Readonly<Record<BannerKind, BannerConfig>> = {
  invalid: {
    tone: 'danger',
    icon: 'alert',
    text: 'The username or password is incorrect. Check both and try again.',
  },
  unavailable: {
    tone: 'danger',
    icon: 'userx',
    text: 'This account cannot sign in right now. Contact your hostel office or the System Admin.',
  },
  service: {
    tone: 'warning',
    icon: 'wifioff',
    text: 'HMS could not be reached. Check your connection and try again.',
  },
  expired: {
    tone: 'info',
    icon: 'clock',
    text: 'Your session has ended. Sign in again to continue.',
  },
  signedout: {
    tone: 'success',
    icon: 'check',
    text: 'You have signed out.',
  },
};

/**
 * Common sign-in page for Students (CMS ID), Hostel Staff, and System Administrators.
 * No role selector: the backend determines the authenticated user's role and portal.
 */
@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, AppIconComponent, AlertBoxComponent],
  template: `
    <div class="login">
      <div class="login-bar" aria-hidden="true"></div>
      <main class="login-main" id="main">
        <div class="login-col">
          <div class="flex flex-col items-center gap-3 text-center">
            <div class="login-logo">
              <img
                [src]="env.logoAssetPath"
                alt="NUST logo placeholder"
                class="w-full h-full object-cover"
              />
            </div>
            <div>
              <div
                class="text-[12px] leading-4 font-semibold tracking-[0.06em]"
                style="color: var(--c-muted)"
              >
                NATIONAL UNIVERSITY OF SCIENCES &amp; TECHNOLOGY
              </div>
              <div
                class="text-[22px] leading-[30px] font-semibold mt-1"
                style="color: var(--c-navy)"
              >
                {{ env.appName }}
              </div>
            </div>
          </div>

          <form
            class="card card-pad stack w-full"
            style="gap: 16px"
            [formGroup]="form"
            (ngSubmit)="onSubmit()"
            novalidate
          >
            <div>
              <h1 style="font-size: 20px; line-height: 28px">Sign in</h1>
              <p class="help mt-0.5">Students, hostel staff and administrators</p>
            </div>

            <div aria-live="polite">
              @if (banner(); as b) {
                <app-alert-box [tone]="b.tone" [icon]="b.icon" [message]="b.text" />
              }
            </div>

            <div class="field">
              <label class="label" for="login-id">Username or CMS ID</label>
              <div
                class="input-group"
                [class.is-invalid]="showIdentifierError()"
              >
                <app-icon name="user" />
                <input
                  #identifierInput
                  id="login-id"
                  name="identifier"
                  type="text"
                  formControlName="identifier"
                  autocomplete="username"
                  autocapitalize="none"
                  spellcheck="false"
                  placeholder="Enter your username or CMS ID"
                  [attr.aria-invalid]="showIdentifierError() ? 'true' : 'false'"
                  [attr.aria-describedby]="showIdentifierError() ? 'e-id' : null"
                  (input)="clearBanner()"
                />
              </div>
              @if (showIdentifierError()) {
                <div class="field-error" id="e-id" role="alert">
                  <app-icon name="alert" size="sm" />
                  <span>Enter your username or CMS ID</span>
                </div>
              }
            </div>

            <div class="field">
              <label class="label" for="login-pw">Password</label>
              <div
                class="input-group"
                [class.is-invalid]="showPasswordError()"
              >
                <app-icon name="lock" />
                <input
                  #passwordInput
                  id="login-pw"
                  name="password"
                  [type]="showPassword() ? 'text' : 'password'"
                  formControlName="password"
                  autocomplete="current-password"
                  placeholder="Enter your password"
                  [attr.aria-invalid]="showPasswordError() ? 'true' : 'false'"
                  [attr.aria-describedby]="showPasswordError() ? 'e-pw' : null"
                  (input)="clearBanner()"
                />
                <button
                  type="button"
                  class="btn btn-ghost btn-icon btn-sm"
                  style="color: var(--c-muted)"
                  [disabled]="submitting()"
                  [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'"
                  [attr.aria-pressed]="showPassword()"
                  (click)="togglePasswordVisibility()"
                >
                  <app-icon [name]="showPassword() ? 'eyeoff' : 'eye'" />
                </button>
              </div>
              @if (showPasswordError()) {
                <div class="field-error" id="e-pw" role="alert">
                  <app-icon name="alert" size="sm" />
                  <span>Enter your password</span>
                </div>
              }
            </div>

            <button
              #submitButton
              type="submit"
              class="btn btn-primary btn-lg btn-block"
              [disabled]="submitting()"
            >
              @if (submitting()) {
                <span class="spinner" aria-hidden="true"></span>
                <span>Signing in…</span>
              } @else {
                <span>Sign in</span>
              }
            </button>

            <p class="help text-center">
              Use your NUST HMS credentials. Never share your password.
            </p>

            <div
              class="help text-center pt-3"
              style="border-top: 1px solid var(--c-divider)"
            >
              Need help signing in? Contact your hostel office.
            </div>
          </form>

          @if (devPreview.isEnabled) {
            <section class="dev-preview-card" aria-labelledby="dev-preview-heading">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <h2 id="dev-preview-heading" style="font-size: 15px; line-height: 22px">
                  Development Preview
                </h2>
                <span class="badge badge-sm t-warning">Dev build only</span>
              </div>
              <p class="help">
                Inspect portal shells without backend authentication. Opens empty UI states only;
                not a real authenticated session and automatically disabled in production builds.
              </p>
              <div class="stack" style="gap: 8px">
                <button
                  type="button"
                  class="btn btn-secondary btn-block"
                  (click)="openPreview('student')"
                >
                  <app-icon name="user" size="sm" />
                  Preview Student Portal
                </button>
                <button
                  type="button"
                  class="btn btn-secondary btn-block"
                  (click)="openPreview('manager')"
                >
                  <app-icon name="building" size="sm" />
                  Preview Manager/Caretaker Portal
                </button>
                <button
                  type="button"
                  class="btn btn-secondary btn-block"
                  (click)="openPreview('admin')"
                >
                  <app-icon name="shield" size="sm" />
                  Preview System Admin Portal
                </button>
              </div>
            </section>
          }
        </div>
      </main>
    </div>
  `,
})
export class LoginComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly layout = inject(LayoutService);
  protected readonly devPreview = inject(DevPreviewService);

  protected readonly env = environment;

  private readonly identifierEl = viewChild<ElementRef<HTMLInputElement>>('identifierInput');
  private readonly passwordEl = viewChild<ElementRef<HTMLInputElement>>('passwordInput');
  private readonly submitEl = viewChild<ElementRef<HTMLButtonElement>>('submitButton');

  protected readonly showPassword = signal(false);
  protected readonly submitting = signal(false);
  protected readonly bannerKind = signal<BannerKind | null>(null);
  protected readonly submittedOnce = signal(false);

  protected readonly form = this.fb.nonNullable.group({
    identifier: ['', [Validators.required]],
    password: ['', [Validators.required]],
  });

  protected readonly banner = computed<BannerConfig | null>(() => {
    const kind = this.bannerKind();
    return kind ? BANNER_MESSAGES[kind] : null;
  });

  ngOnInit(): void {
    this.layout.setRole(null);

    const notice = this.auth.consumeSessionNotice();
    if (notice) {
      this.bannerKind.set(notice);
    } else {
      const reasonParam = this.route.snapshot.queryParamMap.get('reason');
      if (reasonParam === 'expired' || reasonParam === 'signedout') {
        this.bannerKind.set(reasonParam);
      }
    }
  }

  protected showIdentifierError(): boolean {
    const ctrl = this.form.controls.identifier;
    return ctrl.invalid && (this.submittedOnce() || ctrl.touched);
  }

  protected showPasswordError(): boolean {
    const ctrl = this.form.controls.password;
    return ctrl.invalid && (this.submittedOnce() || ctrl.touched);
  }

  protected togglePasswordVisibility(): void {
    this.showPassword.update((v) => !v);
  }

  protected clearBanner(): void {
    if (this.bannerKind() !== null) {
      this.bannerKind.set(null);
    }
  }

  protected openPreview(portal: PortalType): void {
    this.devPreview.enterPreview(portal);
  }

  protected async onSubmit(): Promise<void> {
    if (this.submitting()) {
      return;
    }

    this.devPreview.clearPreview();
    this.submittedOnce.set(true);
    this.bannerKind.set(null);

    const identifier = this.form.controls.identifier.value.trim();
    const password = this.form.controls.password.value;

    if (!identifier) {
      this.form.controls.identifier.setErrors({ required: true });
      this.identifierEl()?.nativeElement.focus();
      return;
    }

    if (!password) {
      this.form.controls.password.setErrors({ required: true });
      this.passwordEl()?.nativeElement.focus();
      return;
    }

    this.submitting.set(true);
    this.form.disable({ emitEvent: false });

    const result = await firstValueFrom(this.auth.login(identifier, password));

    if (result.ok && result.user) {
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
      const target = this.auth.resolvePostLoginUrl(result.user, returnUrl);
      await this.router.navigateByUrl(target, { replaceUrl: true });
      return;
    }

    this.submitting.set(false);
    this.form.enable({ emitEvent: false });
    this.bannerKind.set(result.errorKind ?? 'service');

    if (result.errorKind === 'invalid') {
      this.form.controls.password.setValue('');
      this.form.controls.password.markAsUntouched();
      this.submittedOnce.set(false);
      setTimeout(() => this.passwordEl()?.nativeElement.focus(), 0);
    } else {
      setTimeout(() => this.submitEl()?.nativeElement.focus(), 0);
    }
  }
}
