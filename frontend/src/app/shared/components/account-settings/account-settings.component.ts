import { Component, computed, inject, input } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { PortalType } from '../../../core/models/api.models';
import { PORTAL_LABEL, ROLE_LABEL } from '../../../core/models/navigation.models';
import { DevPreviewService } from '../../../core/services/dev-preview.service';
import { AlertBoxComponent } from '../alert-box/alert-box.component';
import { BreadcrumbItem, PageHeaderComponent } from '../page-header/page-header.component';

/**
 * Shared read-only Account Settings page across all three portals
 * matching `prototype-reference/js/pages/account.js` without prototype demo password notes.
 */
@Component({
  selector: 'app-account-settings',
  imports: [PageHeaderComponent, AlertBoxComponent],
  template: `
    <app-page-header title="Account settings" [crumbs]="crumbs()" />

    <div class="stack" style="gap: 20px">
      @if (isPreviewOnly()) {
        <app-alert-box
          tone="info"
          title="Development Preview session"
          message="No live user account is signed in. Account details appear here after authenticating against the NUST HMS backend."
        />
      }

      <section class="card card-pad stack" aria-labelledby="acc-details-h">
        <h2 id="acc-details-h">Account</h2>
        <div class="kv">
          <div>
            <div class="k">Name</div>
            <div class="v">{{ displayName() }}</div>
          </div>
          <div>
            <div class="k">{{ identifierLabel() }}</div>
            <div class="v mono">{{ displayIdentifier() }}</div>
          </div>
          <div>
            <div class="k">Role</div>
            <div class="v">{{ displayRole() }}</div>
          </div>
          @if (portal() !== 'admin') {
            <div>
              <div class="k">Hostel</div>
              <div class="v">{{ displayHostel() }}</div>
            </div>
          }
          <div>
            <div class="k">Session mode</div>
            <div class="v">{{ sessionModeLabel() }}</div>
          </div>
        </div>
      </section>

      <section class="card card-pad stack" aria-labelledby="acc-pwd-h">
        <h2 id="acc-pwd-h">Password &amp; recovery</h2>
        <app-alert-box
          tone="info"
          title="Managed by NUST HMS authentication service"
          message="Password changes and account recovery are processed by the backend authentication system. Students cannot self-reset credentials in the frontend; contact your Hostel Manager or System Admin if you need account assistance."
        />
      </section>
    </div>
  `,
})
export class AccountSettingsComponent {
  private readonly auth = inject(AuthService);
  private readonly devPreview = inject(DevPreviewService);

  readonly portal = input.required<PortalType>();

  protected readonly isPreviewOnly = computed(
    () => this.devPreview.isActive() && !this.auth.isAuthenticated(),
  );

  protected readonly crumbs = computed<readonly BreadcrumbItem[]>(() => {
    const p = this.portal();
    return [
      { label: PORTAL_LABEL[p], route: `/${p}/dashboard` },
      { label: 'Account settings' },
    ];
  });

  protected readonly identifierLabel = computed(() =>
    this.portal() === 'student' ? 'CMS ID' : 'Username',
  );

  protected readonly displayName = computed(
    () =>
      this.auth.currentUser()?.fullName ??
      (this.isPreviewOnly() ? 'Development Preview' : 'Not signed in'),
  );

  protected readonly displayIdentifier = computed(
    () => this.auth.currentUser()?.username ?? 'Not available',
  );

  protected readonly displayRole = computed(() => {
    const user = this.auth.currentUser();
    if (user) {
      return ROLE_LABEL[user.role];
    }
    return this.isPreviewOnly() ? this.devPreview.previewRoleLabel() : 'Not available';
  });

  protected readonly displayHostel = computed(() => {
    const user = this.auth.currentUser();
    if (!user) {
      return 'Not available';
    }
    return user.hostelName ?? (user.assignedHostelId ? `Assigned (${user.assignedHostelId})` : 'Not assigned');
  });

  protected readonly sessionModeLabel = computed(() => {
    if (this.auth.isAuthenticated()) {
      return 'Authenticated session';
    }
    if (this.isPreviewOnly()) {
      return 'Development Preview (unauthenticated)';
    }
    return 'Not signed in';
  });
}
