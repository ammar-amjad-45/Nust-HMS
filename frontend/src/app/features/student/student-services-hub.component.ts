import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PORTAL_NAV } from '../../core/models/navigation.models';
import { AppIconComponent } from '../../shared/components/app-icon/app-icon.component';
import {
  BreadcrumbItem,
  PageHeaderComponent,
} from '../../shared/components/page-header/page-header.component';

/**
 * Student Requests & Services hub (approved mobile Requests tab & breadcrumb parent).
 */
@Component({
  selector: 'app-student-services-hub',
  imports: [RouterLink, AppIconComponent, PageHeaderComponent],
  template: `
    <app-page-header title="Requests & Services" [crumbs]="crumbs" />

    <nav class="card overflow-hidden" aria-label="Requests and services">
      @for (item of items; track item.key) {
        <a class="hub-row" [routerLink]="item.route">
          <span class="hub-icon">
            <app-icon [name]="item.icon" />
          </span>
          <span class="flex-1 min-w-0">
            <span class="block font-semibold">{{ item.label }}</span>
            @if (item.description) {
              <span class="help block">{{ item.description }}</span>
            }
          </span>
          <app-icon name="chevr" />
        </a>
      }
    </nav>
  `,
})
export class StudentServicesHubComponent {
  protected readonly crumbs: readonly BreadcrumbItem[] = [
    { label: 'Student', route: '/student/dashboard' },
    { label: 'Requests & Services' },
  ];

  protected readonly items =
    PORTAL_NAV.student.find((g) => g.slug === 'requests-and-services')?.items ?? [];
}
