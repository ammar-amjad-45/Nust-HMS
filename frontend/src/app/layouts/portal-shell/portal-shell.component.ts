import {
  Component,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PortalType } from '../../core/models/api.models';
import {
  PORTAL_NAV,
  STUDENT_BOTTOM_NAV,
  StudentBottomNavItem,
} from '../../core/models/navigation.models';
import { DevPreviewService } from '../../core/services/dev-preview.service';
import { LayoutService } from '../../core/services/layout.service';
import { NotificationService } from '../../core/services/notification.service';
import { AppIconComponent } from '../../shared/components/app-icon/app-icon.component';
import { ShellHeaderComponent } from '../shell-header/shell-header.component';
import { ShellSidebarComponent } from '../shell-sidebar/shell-sidebar.component';

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'nust-hms-sidebar-collapsed';

@Component({
  selector: 'app-portal-shell',
  imports: [RouterOutlet, RouterLink, ShellHeaderComponent, ShellSidebarComponent, AppIconComponent],
  template: `
    <div
      class="app"
      [class.is-collapsed]="sidebarCollapsed()"
      [class.has-dev-preview]="isPreviewBannerVisible()"
    >
      <button type="button" class="skip-link" (click)="skipToMain()">
        Skip to main content
      </button>

      @if (isPreviewBannerVisible()) {
        <div class="dev-preview-bar" role="status" aria-label="Development preview notice">
          <div class="flex items-center gap-2 min-w-0">
            <span class="dev-preview-badge">
              <app-icon name="alert" size="sm" />
              DEVELOPMENT PREVIEW
            </span>
            <span class="dev-preview-note">
              Not an authenticated session · UI inspection only
            </span>
          </div>

          <div class="dev-preview-actions">
            <button
              type="button"
              class="dev-preview-btn"
              [attr.aria-current]="portal() === 'student' ? 'true' : null"
              (click)="switchPreview('student')"
            >
              Student
            </button>
            <button
              type="button"
              class="dev-preview-btn"
              [attr.aria-current]="portal() === 'manager' ? 'true' : null"
              (click)="switchPreview('manager')"
            >
              Manager
            </button>
            <button
              type="button"
              class="dev-preview-btn"
              [attr.aria-current]="portal() === 'admin' ? 'true' : null"
              (click)="switchPreview('admin')"
            >
              Admin
            </button>
            <button
              type="button"
              class="dev-preview-btn"
              (click)="devPreview.exitPreview()"
            >
              Exit preview
            </button>
          </div>
        </div>
      }

      <app-shell-header
        [portal]="portal()"
        [sidebarCollapsed]="sidebarCollapsed()"
        [drawerOpen]="drawerOpen()"
        (menuToggle)="onMenuToggle()"
      />

      <div class="body">
        <app-shell-sidebar
          [navGroups]="navGroups()"
          [drawerOpen]="drawerOpen()"
          (drawerClose)="drawerOpen.set(false)"
        />

        <main #mainEl class="main" id="main" tabindex="-1">
          <div class="page">
            <router-outlet />
          </div>
        </main>
      </div>

      @if (portal() === 'student') {
        <nav class="bnav" id="bnav" aria-label="Primary">
          @for (tab of bottomNav; track tab.key) {
            <a
              [routerLink]="tab.route"
              [class.is-active]="isBottomTabActive(tab)"
              [attr.aria-current]="isBottomTabActive(tab) ? 'page' : null"
              [attr.aria-label]="
                tab.showUnreadCount && notifications.unreadCount() > 0
                  ? tab.label + ', ' + notifications.unreadCount() + ' unread'
                  : tab.label
              "
            >
              <span class="relative inline-flex">
                <app-icon [name]="tab.icon" size="lg" />
                @if (tab.showUnreadCount && notifications.unreadCount() > 0) {
                  <span class="bcount" aria-hidden="true">
                    {{ notifications.unreadCount() > 9 ? '9+' : notifications.unreadCount() }}
                  </span>
                }
              </span>
              <span>{{ tab.label }}</span>
            </a>
          }
        </nav>
      }
    </div>
  `,
})
export class PortalShellComponent implements OnInit {
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  protected readonly devPreview = inject(DevPreviewService);
  protected readonly layout = inject(LayoutService);
  protected readonly notifications = inject(NotificationService);

  readonly portal = input.required<PortalType>();

  private readonly mainEl = viewChild<ElementRef<HTMLElement>>('mainEl');

  protected readonly bottomNav = STUDENT_BOTTOM_NAV;
  protected readonly drawerOpen = signal(false);
  protected readonly currentUrl = signal(this.router.url);
  protected readonly sidebarCollapsed = signal<boolean>(this.readCollapsedPref());

  protected readonly navGroups = computed(() => PORTAL_NAV[this.portal()]);
  protected readonly isPreviewBannerVisible = computed(
    () => this.devPreview.isActive() && !this.auth.isAuthenticated(),
  );

  constructor() {
    effect(() => {
      if (!this.layout.isDrawer() && this.drawerOpen()) {
        this.drawerOpen.set(false);
      }
    });

    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => {
        this.currentUrl.set(event.urlAfterRedirects);
        this.drawerOpen.set(false);
      });
  }

  ngOnInit(): void {
    // Only fetch backend notifications for real authenticated sessions.
    if (this.auth.isAuthenticated()) {
      void this.notifications.load();
    } else {
      this.notifications.reset();
    }
  }

  protected switchPreview(portal: PortalType): void {
    this.devPreview.enterPreview(portal);
  }

  protected onMenuToggle(): void {
    if (this.layout.isDrawer()) {
      this.drawerOpen.update((v) => !v);
      return;
    }
    this.sidebarCollapsed.update((prev) => {
      const next = !prev;
      this.saveCollapsedPref(next);
      return next;
    });
  }

  protected skipToMain(): void {
    this.mainEl()?.nativeElement.focus();
  }

  protected isBottomTabActive(tab: StudentBottomNavItem): boolean {
    const url = this.currentUrl().split('?')[0].split('#')[0];
    return tab.ownsPrefixes.some((prefix) => url === prefix || url.startsWith(prefix + '/'));
  }

  private readCollapsedPref(): boolean {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private saveCollapsedPref(collapsed: boolean): void {
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(collapsed));
    } catch {
      // Ignore storage access errors in restricted browsing modes.
    }
  }
}
