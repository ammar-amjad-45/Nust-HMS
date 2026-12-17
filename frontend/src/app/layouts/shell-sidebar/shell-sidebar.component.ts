import { Component, HostListener, computed, inject, input, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { PortalNavGroup, ROLE_LABEL } from '../../core/models/navigation.models';
import { DevPreviewService } from '../../core/services/dev-preview.service';
import { AppIconComponent } from '../../shared/components/app-icon/app-icon.component';
import { BrandLogoComponent } from '../../shared/components/brand-logo/brand-logo.component';

@Component({
  selector: 'app-shell-sidebar',
  imports: [RouterLink, RouterLinkActive, AppIconComponent, BrandLogoComponent],
  template: `
    <!-- Desktop / Laptop Persistent Collapsible Sidebar -->
    <nav class="side" id="side" aria-label="Main navigation">
      @for (group of navGroups(); track group.slug; let gi = $index) {
        @if (gi > 0) {
          <div class="side-rule" aria-hidden="true"></div>
        }
        <div class="side-group">
          <span>{{ group.group }}</span>
          @if (group.onlyBadge) {
            <span class="side-only">{{ group.onlyBadge }}</span>
          }
        </div>
        <div class="side-list">
          @for (item of group.items; track item.key) {
            <a
              class="nav"
              [routerLink]="item.route"
              routerLinkActive="is-active"
              ariaCurrentWhenActive="page"
              [attr.title]="item.label"
            >
              <app-icon [name]="item.icon" />
              <span class="nav-label">{{ item.label }}</span>
              @if (item.badgeKey && badgeCount(item.badgeKey) > 0) {
                <span
                  class="nav-count"
                  [attr.aria-label]="badgeCount(item.badgeKey) + ' pending'"
                >
                  {{ badgeCount(item.badgeKey) }}
                </span>
              }
            </a>
          }
        </div>
      }
    </nav>

    <!-- Tablet / Mobile Slide-out Navigation Drawer -->
    @if (drawerOpen()) {
      <div
        class="drawer-backdrop"
        aria-hidden="true"
        (click)="drawerClose.emit()"
      ></div>
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="Navigation menu">
        <div class="drawer-head">
          <div class="flex items-center gap-2.5 min-w-0">
            <app-brand-logo variant="navbar" />
            <strong class="whitespace-nowrap">{{ env.shortName }}</strong>
          </div>
          <button
            type="button"
            class="hdr-btn"
            aria-label="Close navigation menu"
            (click)="drawerClose.emit()"
          >
            <app-icon name="x" />
          </button>
        </div>

        <div class="drawer-who">
          <strong style="color: var(--c-navy)">{{ userName() }}</strong>
          <span class="help">{{ userSubtitle() }}</span>
        </div>

        <nav class="drawer-list" aria-label="Mobile navigation">
          @for (group of navGroups(); track group.slug) {
            <div class="side-group">
              <span>{{ group.group }}</span>
              @if (group.onlyBadge) {
                <span class="side-only">{{ group.onlyBadge }}</span>
              }
            </div>
            <div class="side-list">
              @for (item of group.items; track item.key) {
                <a
                  class="nav"
                  [routerLink]="item.route"
                  routerLinkActive="is-active"
                  ariaCurrentWhenActive="page"
                  (click)="drawerClose.emit()"
                >
                  <app-icon [name]="item.icon" />
                  <span class="nav-label">{{ item.label }}</span>
                  @if (item.badgeKey && badgeCount(item.badgeKey) > 0) {
                    <span
                      class="nav-count"
                      [attr.aria-label]="badgeCount(item.badgeKey) + ' pending'"
                    >
                      {{ badgeCount(item.badgeKey) }}
                    </span>
                  }
                </a>
              }
            </div>
          }
        </nav>
      </aside>
    }
  `,
})
export class ShellSidebarComponent {
  private readonly auth = inject(AuthService);
  private readonly devPreview = inject(DevPreviewService);

  protected readonly env = environment;

  readonly navGroups = input.required<readonly PortalNavGroup[]>();
  readonly drawerOpen = input<boolean>(false);
  readonly badgeCounts = input<Readonly<Record<string, number>>>({});
  readonly drawerClose = output<void>();

  protected readonly userName = computed(() => {
    if (this.devPreview.isActive() && !this.auth.isAuthenticated()) {
      return 'Preview Mode';
    }
    return this.auth.currentUser()?.fullName ?? 'Authenticated User';
  });

  protected readonly userSubtitle = computed(() => {
    if (this.devPreview.isActive() && !this.auth.isAuthenticated()) {
      return `${this.devPreview.previewRoleLabel()} · Not authenticated`;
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

  protected badgeCount(key: string): number {
    return this.badgeCounts()[key] ?? 0;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.drawerOpen()) {
      this.drawerClose.emit();
    }
  }
}
