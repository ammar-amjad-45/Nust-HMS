import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

@Component({
  selector: 'app-forbidden',
  imports: [RouterLink, PageHeaderComponent, EmptyStateComponent],
  template: `
    <main class="main" id="main">
      <div class="page">
        <app-page-header
          title="Access denied"
          [crumbs]="[{ label: 'Dashboard', route: homeRoute() }, { label: 'Access denied' }]"
        />
        <div class="card">
          <app-empty-state
            icon="lock"
            title="You do not have access to this page"
            description="This page belongs to another portal or requires additional permissions. Your assigned role decides which pages you can open."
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
export class ForbiddenComponent {
  protected readonly auth = inject(AuthService);

  protected homeRoute(): string {
    return this.auth.homeRouteForUser();
  }
}
