import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppIconComponent } from '../app-icon/app-icon.component';

export interface BreadcrumbItem {
  readonly label: string;
  readonly route?: string | readonly string[];
}

@Component({
  selector: 'app-page-header',
  imports: [RouterLink, AppIconComponent],
  template: `
    <div class="stack" style="gap: 8px">
      @if (crumbs().length > 0) {
        <nav class="crumbs" aria-label="Breadcrumb">
          @for (crumb of crumbs(); track crumb.label; let i = $index; let last = $last) {
            @if (i > 0) {
              <app-icon name="chevr" size="sm" />
            }
            @if (last) {
              <span class="crumb-current" aria-current="page">{{ crumb.label }}</span>
            } @else if (crumb.route) {
              <a class="crumb-link" [routerLink]="crumb.route">{{ crumb.label }}</a>
            } @else {
              <span>{{ crumb.label }}</span>
            }
          }
        </nav>
      }

      <div class="page-head">
        <div class="titles">
          <div class="flex flex-wrap items-center gap-2.5">
            <h1>{{ title() }}</h1>
            @if (scopeLabel()) {
              <span class="scope-chip">
                <app-icon name="building" size="sm" />
                {{ scopeLabel() }}
              </span>
            }
          </div>
          @if (subtitle()) {
            <p class="muted">{{ subtitle() }}</p>
          }
        </div>

        <div class="actions">
          <ng-content select="[actions]" />
        </div>
      </div>
    </div>
  `,
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly crumbs = input<readonly BreadcrumbItem[]>([]);
  readonly scopeLabel = input<string>('');
}
