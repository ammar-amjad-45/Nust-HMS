import { Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { PortalType } from '../../../core/models/api.models';
import {
  PORTAL_LABEL,
  breadcrumbsForModule,
  findNavItemByRoute,
} from '../../../core/models/navigation.models';
import { DevPreviewService } from '../../../core/services/dev-preview.service';
import { IconName } from '../app-icon/icon-paths';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
import { BreadcrumbItem, PageHeaderComponent } from '../page-header/page-header.component';

/**
 * Clean Phase 4 shell placeholder rendered for portal module routes.
 * Displays real clickable breadcrumbs, page header, and assigned-hostel scope
 * without prematurely implementing Phase 5–7 operational modules or fabricated data.
 */
@Component({
  selector: 'app-module-shell-placeholder',
  imports: [PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header
      [title]="resolvedTitle()"
      [subtitle]="resolvedSubtitle()"
      [crumbs]="crumbs()"
      [scopeLabel]="hostelScope()"
    />

    <section class="card">
      <app-empty-state
        [icon]="resolvedIcon()"
        [title]="resolvedTitle() + ' shell ready'"
        [description]="placeholderDescription()"
      />
    </section>
  `,
})
export class ModuleShellPlaceholderComponent {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly devPreview = inject(DevPreviewService);

  readonly portal = input.required<PortalType>();
  readonly pageTitle = input<string>('');
  readonly pageSubtitle = input<string>('');
  readonly icon = input<IconName | null>(null);
  readonly targetPhase = input<string>('');

  private readonly activeUrl = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  private readonly currentPath = computed(() => this.activeUrl().split('?')[0].split('#')[0]);

  private readonly navMatch = computed(() =>
    findNavItemByRoute(this.portal(), this.currentPath()),
  );

  protected readonly resolvedTitle = computed(
    () => this.pageTitle() || this.navMatch()?.item.label || 'Module',
  );

  protected readonly resolvedSubtitle = computed(
    () => this.pageSubtitle() || this.navMatch()?.item.description || '',
  );

  protected readonly resolvedIcon = computed<IconName>(
    () => this.icon() ?? this.navMatch()?.item.icon ?? 'layers',
  );

  protected readonly hostelScope = computed(() => {
    if (this.portal() === 'manager') {
      if (this.devPreview.isActive() && !this.auth.isAuthenticated()) {
        return 'Assigned Hostel (Preview)';
      }
      const user = this.auth.currentUser();
      if (user?.hostelName) {
        return user.hostelName;
      }
    }
    return '';
  });

  protected readonly crumbs = computed<readonly BreadcrumbItem[]>(() => {
    const p = this.portal();
    const path = this.currentPath();
    if (this.navMatch()) {
      return breadcrumbsForModule(p, path);
    }
    return [
      { label: PORTAL_LABEL[p], route: `/${p}/dashboard` },
      { label: this.resolvedTitle() },
    ];
  });

  protected readonly placeholderDescription = computed(() => {
    const phase =
      this.targetPhase() ||
      (this.portal() === 'student'
        ? 'Phase 5 (Student Portal)'
        : this.portal() === 'manager'
          ? 'Phase 6 (Manager/Caretaker Portal)'
          : 'Phase 7 (System Admin Portal)');
    return `Navigation, access guards, and breadcrumbs are active. Operational content and /api/v1 integration for this module will be built in ${phase}.`;
  });
}
