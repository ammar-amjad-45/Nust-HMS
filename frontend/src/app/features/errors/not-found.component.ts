import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink, PageHeaderComponent, EmptyStateComponent],
  template: `
    <main class="main" id="main">
      <div class="page">
        <app-page-header
          title="Page not found"
          [crumbs]="[{ label: 'Dashboard', route: homeRoute() }, { label: 'Page not found' }]"
        />
        <div class="card">
          <app-empty-state
            icon="search"
            title="This page does not exist"
            description="The link may be mistyped or the page may have moved."
          >
            <a class="btn btn-primary" [routerLink]="homeRoute()">
              {{ auth.isAuthenticated() ? 'Go to dashboard' : 'Go to sign in' }}
            </a>
          </app-empty-state>
        </div>
      </div>
    </main>
  `,
})
export class NotFoundComponent {
  protected readonly auth = inject(AuthService);

  protected homeRoute(): string {
    return this.auth.homeRouteForUser();
  }
}
