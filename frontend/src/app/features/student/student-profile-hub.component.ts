import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { DevPreviewService } from '../../core/services/dev-preview.service';
import { NotificationService } from '../../core/services/notification.service';
import { AppIconComponent } from '../../shared/components/app-icon/app-icon.component';
import {
  BreadcrumbItem,
  PageHeaderComponent,
} from '../../shared/components/page-header/page-header.component';
import { InitialsPipe } from '../../shared/pipes/initials.pipe';

/**
 * Student Profile hub (approved mobile Profile tab):
 * My Profile, My Room, Account settings, and Log out.
 */
@Component({
  selector: 'app-student-profile-hub',
  imports: [RouterLink, AppIconComponent, PageHeaderComponent, InitialsPipe],
  template: `
    <app-page-header title="Profile" [crumbs]="crumbs" />

    <section class="card card-pad flex items-center gap-3.5">
      <span class="avatar avatar-lg">{{ fullName() | initials }}</span>
      <div class="min-w-0">
        <div class="font-semibold text-[#142F50] text-[16px] truncate">{{ fullName() }}</div>
        @if (username()) {
          <div class="help mono">CMS {{ username() }}</div>
        }
        @if (hostelName()) {
          <div class="help">{{ hostelName() }}</div>
        }
      </div>
    </section>

    <nav class="card overflow-hidden" aria-label="Profile and account">
      <a class="hub-row" routerLink="/student/profile">
        <span class="hub-icon"><app-icon name="idcard" /></span>
        <span class="flex-1 min-w-0">
          <span class="block font-semibold">My Profile</span>
          <span class="help block">Personal, academic, contact, and guardian details</span>
        </span>
        <app-icon name="chevr" />
      </a>

      <a class="hub-row" routerLink="/student/room">
        <span class="hub-icon"><app-icon name="bed" /></span>
        <span class="flex-1 min-w-0">
          <span class="block font-semibold">My Room</span>
          <span class="help block">Hostel, floor, room, bed, roommates, and allocation history</span>
        </span>
        <app-icon name="chevr" />
      </a>

      <a class="hub-row" routerLink="/student/account">
        <span class="hub-icon"><app-icon name="gear" /></span>
        <span class="flex-1 min-w-0">
          <span class="block font-semibold">Account settings</span>
        </span>
        <app-icon name="chevr" />
      </a>

      @if (isPreviewMode()) {
        <button
          type="button"
          class="hub-row hub-row-danger w-full border-0 text-left"
          (click)="devPreview.exitPreview()"
        >
          <span class="hub-icon"><app-icon name="logout" /></span>
          <span class="flex-1 font-semibold">Exit preview</span>
        </button>
      } @else {
        <button
          type="button"
          class="hub-row hub-row-danger w-full border-0 text-left"
          (click)="onLogout()"
        >
          <span class="hub-icon"><app-icon name="logout" /></span>
          <span class="flex-1 font-semibold">Log out</span>
        </button>
      }
    </nav>
  `,
})
export class StudentProfileHubComponent {
  private readonly auth = inject(AuthService);
  protected readonly devPreview = inject(DevPreviewService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);

  protected readonly crumbs: readonly BreadcrumbItem[] = [
    { label: 'Student', route: '/student/dashboard' },
    { label: 'Profile' },
  ];

  protected readonly isPreviewMode = computed(
    () => this.devPreview.isActive() && !this.auth.isAuthenticated(),
  );

  protected readonly fullName = computed(() =>
    this.isPreviewMode() ? 'Preview Mode' : (this.auth.currentUser()?.fullName ?? 'Student'),
  );
  protected readonly username = computed(() =>
    this.isPreviewMode() ? '' : (this.auth.currentUser()?.username ?? ''),
  );
  protected readonly hostelName = computed(() =>
    this.isPreviewMode() ? 'Not an authenticated session' : (this.auth.currentUser()?.hostelName ?? ''),
  );

  protected async onLogout(): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Log out?',
      message: 'You will need to sign in again to continue.',
      confirmLabel: 'Log out',
      cancelLabel: 'Stay signed in',
      tone: 'info',
    });

    if (!confirmed) {
      return;
    }

    await firstValueFrom(this.auth.logout());
    this.notifications.reset();
    await this.router.navigate(['/login'], { replaceUrl: true });
  }
}
