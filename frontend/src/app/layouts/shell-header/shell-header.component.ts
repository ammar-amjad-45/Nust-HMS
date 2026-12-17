import { DOCUMENT } from '@angular/common';
import {
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { PortalType } from '../../core/models/api.models';
import { NOTIFICATIONS_ROUTE, ROLE_LABEL } from '../../core/models/navigation.models';
import { NotificationItem } from '../../core/models/notification.models';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { DevPreviewService } from '../../core/services/dev-preview.service';
import { LayoutService } from '../../core/services/layout.service';
import { NotificationService } from '../../core/services/notification.service';
import { ToastService } from '../../core/services/toast.service';
import { AppIconComponent } from '../../shared/components/app-icon/app-icon.component';
import { IconName } from '../../shared/components/app-icon/icon-paths';
import { BrandLogoComponent } from '../../shared/components/brand-logo/brand-logo.component';
import { InitialsPipe } from '../../shared/pipes/initials.pipe';

type OpenPopover = 'notif' | 'profile' | null;

interface ProfileLink {
  readonly route: string;
  readonly icon: IconName;
  readonly label: string;
}

const MAX_DROPDOWN_NOTIFICATIONS = 8;

@Component({
  selector: 'app-shell-header',
  imports: [RouterLink, AppIconComponent, BrandLogoComponent, InitialsPipe],
  template: `
    <header class="hdr" id="hdr">
      <div class="hdr-l flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          class="hdr-btn hdr-menu"
          [attr.aria-label]="menuAriaLabel()"
          [attr.aria-expanded]="layout.isDrawer() ? drawerOpen() : !sidebarCollapsed()"
          [attr.title]="menuAriaLabel()"
          (click)="menuToggle.emit()"
        >
          <app-icon [name]="layout.isDrawer() ? 'menu' : 'panel'" />
        </button>

        <app-brand-logo variant="navbar" />

        <span class="hdr-div" aria-hidden="true"></span>

        <span class="hdr-title whitespace-nowrap">
          <span class="full">{{ env.appName }}</span>
          <span class="short">{{ env.shortName }}</span>
        </span>

        @if (hostelTag()) {
          <span class="hdr-tag">{{ hostelTag() }}</span>
        }
      </div>

      <div class="hdr-r">
        <button
          type="button"
          class="hdr-btn hdr-fs"
          [attr.aria-label]="isFullscreen() ? 'Exit full screen' : 'Enter full screen'"
          [attr.title]="isFullscreen() ? 'Exit full screen' : 'Full screen'"
          (click)="toggleFullscreen()"
        >
          <app-icon [name]="isFullscreen() ? 'min' : 'max'" />
        </button>

        <!-- Notifications Popover -->
        <div class="pop-anchor" #notifAnchor>
          <button
            #notifTrigger
            type="button"
            class="hdr-btn"
            aria-haspopup="true"
            [attr.aria-expanded]="openPopover() === 'notif'"
            [attr.aria-label]="'Notifications, ' + notifications.unreadCount() + ' unread'"
            title="Notifications"
            (click)="togglePopover('notif')"
          >
            <app-icon name="bell" />
            @if (notifications.unreadCount() > 0) {
              <span class="hdr-count" aria-hidden="true">
                {{ notifications.unreadCount() > 99 ? '99+' : notifications.unreadCount() }}
              </span>
            }
          </button>

          @if (openPopover() === 'notif') {
            <div class="pop np" role="dialog" aria-label="Notifications">
              <div class="np-head">
                <div class="np-heading">
                  <h2 class="np-h">Notifications</h2>
                  @if (notifications.unreadCount() > 0) {
                    <span class="np-count">{{ notifications.unreadCount() }} unread</span>
                  }
                </div>
                <button
                  type="button"
                  class="np-markall"
                  [disabled]="notifications.unreadCount() === 0 || notifications.mutating()"
                  (click)="onMarkAllRead()"
                >
                  <app-icon name="check" size="sm" />
                  Mark all as read
                </button>
              </div>

              <div class="np-scroll">
                @if (notifications.loading()) {
                  <div class="p-4 stack" aria-busy="true">
                    <span class="sk" style="width: 65%"></span>
                    <span class="sk" style="width: 90%"></span>
                    <span class="sk" style="width: 50%"></span>
                  </div>
                } @else if (notifications.error(); as err) {
                  <div class="np-empty" role="alert">
                    <span
                      class="np-icon np-icon-lg"
                      style="background: var(--err-bg); color: var(--err-fg)"
                    >
                      <app-icon name="alert" />
                    </span>
                    <strong>Could not load notifications</strong>
                    <span>{{ err }}</span>
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm mt-2"
                      (click)="notifications.load()"
                    >
                      <app-icon name="refresh" size="sm" />
                      Try again
                    </button>
                  </div>
                } @else if (notifications.items().length === 0) {
                  <div class="np-empty">
                    <span class="np-icon np-icon-lg" aria-hidden="true">
                      <app-icon name="bell" />
                    </span>
                    <strong>No notifications</strong>
                    <span>Updates about your requests appear here.</span>
                  </div>
                } @else {
                  @if (dropdownUnread().length > 0) {
                    <div class="np-group" role="presentation">New</div>
                    <ul class="np-list" role="list">
                      @for (item of dropdownUnread(); track item.id) {
                        <li>
                          <button
                            type="button"
                            class="np-item is-unread"
                            (click)="onOpenNotification(item)"
                          >
                            <span class="np-icon" aria-hidden="true">
                              <app-icon [name]="notifications.classifyIcon(item).icon" />
                            </span>
                            <span class="np-text">
                              <span class="np-title">{{ item.title }}</span>
                              @if (item.body) {
                                <span class="np-body">{{ item.body }}</span>
                              }
                              <span class="np-time">
                                {{ notifications.formatRelativeTime(item.createdAt) }}
                              </span>
                            </span>
                            <span class="np-dot" aria-hidden="true"></span>
                          </button>
                        </li>
                      }
                    </ul>
                  }

                  @if (dropdownRead().length > 0) {
                    <div class="np-group" role="presentation">
                      {{ dropdownUnread().length > 0 ? 'Earlier' : 'Recent' }}
                    </div>
                    <ul class="np-list" role="list">
                      @for (item of dropdownRead(); track item.id) {
                        <li>
                          <button
                            type="button"
                            class="np-item is-read"
                            (click)="onOpenNotification(item)"
                          >
                            <span class="np-icon" aria-hidden="true">
                              <app-icon [name]="notifications.classifyIcon(item).icon" />
                            </span>
                            <span class="np-text">
                              <span class="np-title">{{ item.title }}</span>
                              @if (item.body) {
                                <span class="np-body">{{ item.body }}</span>
                              }
                              <span class="np-time">
                                {{ notifications.formatRelativeTime(item.createdAt) }}
                              </span>
                            </span>
                          </button>
                        </li>
                      }
                    </ul>
                  }
                }
              </div>

              <div class="np-foot">
                <a
                  class="np-viewall"
                  [routerLink]="notificationsRoute()"
                  (click)="closePopover()"
                >
                  View all notifications
                  <app-icon name="arrowr" size="sm" />
                </a>
              </div>
            </div>
          }
        </div>

        <!-- Profile Menu Popover -->
        <div class="pop-anchor" #profileAnchor>
          <button
            #profileTrigger
            type="button"
            class="hdr-profile"
            aria-haspopup="true"
            [attr.aria-expanded]="openPopover() === 'profile'"
            [attr.aria-label]="'Account menu for ' + userFullName()"
            (click)="togglePopover('profile')"
          >
            <span class="avatar">{{ userFullName() | initials }}</span>
            <span class="hdr-name">
              <strong class="text-[14px] font-semibold">{{ userFullName() }}</strong>
              <small class="text-[12px] opacity-85">{{ roleLabel() }}</small>
            </span>
            <span class="chev">
              <app-icon name="chevd" size="sm" />
            </span>
          </button>

          @if (openPopover() === 'profile') {
            <div class="pop pop-profile" role="menu" aria-label="Account menu">
              <div
                class="flex items-center gap-3 p-3.5"
                style="border-bottom: 1px solid var(--c-divider)"
              >
                <span class="avatar avatar-lg">{{ userFullName() | initials }}</span>
                <div class="min-w-0">
                  <div class="font-semibold text-[#142F50] truncate">{{ userFullName() }}</div>
                  <div class="help truncate">{{ profileSubtitle() }}</div>
                  @if (auth.currentUser()?.username; as username) {
                    <div class="help mono mt-0.5 truncate">{{ username }}</div>
                  }
                </div>
              </div>

              <div class="p-1.5">
                @for (item of profileLinks(); track item.route) {
                  <a
                    class="menu-item"
                    role="menuitem"
                    [routerLink]="item.route"
                    (click)="closePopover()"
                  >
                    <app-icon [name]="item.icon" />
                    <span>{{ item.label }}</span>
                  </a>
                }
                <div class="menu-sep"></div>
                @if (isPreviewMode()) {
                  <button
                    type="button"
                    class="menu-item danger"
                    role="menuitem"
                    (click)="onExitPreview()"
                  >
                    <app-icon name="logout" />
                    <span>Exit preview</span>
                  </button>
                } @else {
                  <button
                    type="button"
                    class="menu-item danger"
                    role="menuitem"
                    (click)="onLogout()"
                  >
                    <app-icon name="logout" />
                    <span>Log out</span>
                  </button>
                }
              </div>
            </div>
          }
        </div>
      </div>
    </header>
  `,
})
export class ShellHeaderComponent {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  protected readonly devPreview = inject(DevPreviewService);
  protected readonly layout = inject(LayoutService);
  protected readonly notifications = inject(NotificationService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  protected readonly env = environment;

  readonly portal = input.required<PortalType>();
  readonly sidebarCollapsed = input<boolean>(false);
  readonly drawerOpen = input<boolean>(false);
  readonly menuToggle = output<void>();

  private readonly notifAnchor = viewChild<ElementRef<HTMLElement>>('notifAnchor');
  private readonly profileAnchor = viewChild<ElementRef<HTMLElement>>('profileAnchor');
  private readonly notifTrigger = viewChild<ElementRef<HTMLButtonElement>>('notifTrigger');
  private readonly profileTrigger = viewChild<ElementRef<HTMLButtonElement>>('profileTrigger');

  protected readonly openPopover = signal<OpenPopover>(null);
  protected readonly isFullscreen = signal<boolean>(
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false,
  );

  protected readonly menuAriaLabel = computed(() => {
    if (this.layout.isDrawer()) {
      return this.drawerOpen() ? 'Close navigation menu' : 'Open navigation menu';
    }
    return this.sidebarCollapsed() ? 'Expand sidebar' : 'Collapse sidebar';
  });

  protected readonly isPreviewMode = computed(
    () => this.devPreview.isActive() && !this.auth.isAuthenticated(),
  );

  protected readonly userFullName = computed(() => {
    if (this.isPreviewMode()) {
      return 'Preview Mode';
    }
    return this.auth.currentUser()?.fullName ?? 'Authenticated User';
  });

  protected readonly roleLabel = computed(() => {
    if (this.isPreviewMode()) {
      return this.devPreview.previewRoleLabel();
    }
    const user = this.auth.currentUser();
    if (!user) {
      return '';
    }
    return user.staffTitle || ROLE_LABEL[user.role];
  });

  protected readonly hostelTag = computed(() => {
    if (this.isPreviewMode()) {
      return this.portal() === 'manager' ? 'Assigned Hostel (Preview)' : '';
    }
    const user = this.auth.currentUser();
    if (!user || user.role === 'admin' || user.role === 'student') {
      return '';
    }
    return user.hostelName ?? '';
  });

  protected readonly profileSubtitle = computed(() => {
    if (this.isPreviewMode()) {
      return this.portal() === 'manager'
        ? `${this.devPreview.previewRoleLabel()} · Not authenticated`
        : `${this.devPreview.previewRoleLabel()} · Not authenticated`;
    }
    const user = this.auth.currentUser();
    if (!user) {
      return '';
    }
    const role = user.staffTitle || ROLE_LABEL[user.role];
    if ((user.role === 'manager' || user.role === 'caretaker') && user.hostelName) {
      return `${role} · ${user.hostelName}`;
    }
    return role;
  });

  protected readonly notificationsRoute = computed(() => NOTIFICATIONS_ROUTE[this.portal()]);

  protected readonly profileLinks = computed<readonly ProfileLink[]>(() => {
    const p = this.portal();
    const links: ProfileLink[] = [];
    if (p === 'student') {
      links.push(
        { route: '/student/profile', icon: 'idcard', label: 'My Profile' },
        { route: '/student/room', icon: 'bed', label: 'My Room' },
      );
    }
    links.push({ route: `/${p}/account`, icon: 'gear', label: 'Account settings' });
    return links;
  });

  protected readonly dropdownUnread = computed(() => this.notifications.unreadItems());

  protected readonly dropdownRead = computed(() => {
    const remaining = Math.max(0, MAX_DROPDOWN_NOTIFICATIONS - this.dropdownUnread().length);
    return this.notifications.readItems().slice(0, remaining);
  });

  @HostListener('document:mousedown', ['$event'])
  onDocumentMouseDown(event: MouseEvent): void {
    const open = this.openPopover();
    if (!open) {
      return;
    }
    const target = event.target as Node | null;
    const inNotif = this.notifAnchor()?.nativeElement.contains(target) ?? false;
    const inProfile = this.profileAnchor()?.nativeElement.contains(target) ?? false;
    if (!inNotif && !inProfile) {
      this.openPopover.set(null);
    }
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    const open = this.openPopover();
    if (!open) {
      return;
    }

    if (event.key === 'Escape') {
      this.openPopover.set(null);
      if (open === 'notif') {
        this.notifTrigger()?.nativeElement.focus();
      } else {
        this.profileTrigger()?.nativeElement.focus();
      }
      return;
    }

    if (open === 'notif' && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      const container = this.notifAnchor()?.nativeElement;
      const items = container
        ? Array.from(container.querySelectorAll<HTMLButtonElement>('.np-item'))
        : [];
      if (items.length === 0) {
        return;
      }
      event.preventDefault();
      const idx = items.indexOf(this.document.activeElement as HTMLButtonElement);
      const next =
        idx < 0 ? 0 : (idx + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
      items[next]?.focus();
    }
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    this.isFullscreen.set(Boolean(this.document.fullscreenElement));
  }

  protected togglePopover(which: Exclude<OpenPopover, null>): void {
    const next = this.openPopover() === which ? null : which;
    this.openPopover.set(next);
    if (
      next === 'notif' &&
      this.auth.isAuthenticated() &&
      !this.notifications.loading() &&
      this.notifications.error()
    ) {
      void this.notifications.load();
    }
  }

  protected closePopover(): void {
    this.openPopover.set(null);
  }

  protected async toggleFullscreen(): Promise<void> {
    try {
      if (this.document.fullscreenElement) {
        await this.document.exitFullscreen();
      } else {
        await this.document.documentElement.requestFullscreen();
      }
    } catch {
      this.toast.show(
        'Full screen is not available in this view. Use your browser’s full-screen option instead.',
        'info',
      );
    }
  }

  protected async onMarkAllRead(): Promise<void> {
    const ok = await this.notifications.markAllAsRead();
    if (ok) {
      this.toast.show('All notifications marked as read.', 'success');
    } else {
      this.toast.show('Could not update notifications. Try again.', 'danger');
    }
  }

  protected async onOpenNotification(item: NotificationItem): Promise<void> {
    this.openPopover.set(null);
    if (!item.read) {
      await this.notifications.markAsRead(item.id);
    }
    if (item.link) {
      await this.router.navigateByUrl(item.link);
    }
  }

  protected onExitPreview(): void {
    this.openPopover.set(null);
    this.devPreview.exitPreview();
  }

  protected async onLogout(): Promise<void> {
    this.openPopover.set(null);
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
