import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { PortalType } from '../../../core/models/api.models';
import {
  PORTAL_LABEL,
  findNavGroup,
} from '../../../core/models/navigation.models';
import { DevPreviewService } from '../../../core/services/dev-preview.service';
import { AppIconComponent } from '../app-icon/app-icon.component';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
import { BreadcrumbItem, PageHeaderComponent } from '../page-header/page-header.component';

/**
 * Clickable section overview landing page for every navigation group.
 * Ensures every breadcrumb parent (e.g., Manager > Services) leads to a real page.
 */
@Component({
  selector: 'app-section-landing',
  imports: [RouterLink, AppIconComponent, PageHeaderComponent, EmptyStateComponent],
  template: `
    @if (group(); as g) {
      <app-page-header
        [title]="g.group"
        [subtitle]="g.items.length + (g.items.length === 1 ? ' module' : ' modules')"
        [crumbs]="crumbs()"
        [scopeLabel]="hostelScope()"
      />

      <nav class="section-grid" [attr.aria-label]="g.group + ' modules'">
        @for (item of g.items; track item.key) {
          <a class="section-card" [routerLink]="item.route">
            <span class="hub-icon">
              <app-icon [name]="item.icon" />
            </span>
            <span class="flex-1 min-w-0">
              <span class="section-title">{{ item.label }}</span>
              @if (item.description) {
                <span class="help block mt-0.5">{{ item.description }}</span>
              }
            </span>
            <app-icon name="chevr" />
          </a>
        }
      </nav>
    } @else {
      <div class="card">
        <app-empty-state
          icon="search"
          title="Section not found"
          description="The requested navigation section does not exist in this portal."
        />
      </div>
    }
  `,
})
export class SectionLandingComponent {
  private readonly auth = inject(AuthService);
  private readonly devPreview = inject(DevPreviewService);

  readonly portal = input.required<PortalType>();
  readonly slug = input.required<string>();

  protected readonly group = computed(() => findNavGroup(this.portal(), this.slug()));

  protected readonly crumbs = computed<readonly BreadcrumbItem[]>(() => {
    const p = this.portal();
    const g = this.group();
    return [
      { label: PORTAL_LABEL[p], route: `/${p}/dashboard` },
      { label: g?.group ?? 'Section' },
    ];
  });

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
}
