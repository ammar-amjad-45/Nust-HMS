import { Component, computed, input } from '@angular/core';
import {
  PROXY_DEPARTMENT_LABELS,
  ProxyDepartmentKey,
} from '../../../core/models/admin.models';
import { AppIconComponent } from '../app-icon/app-icon.component';

/**
 * Standardized departmental proxy attribution banner matching `.proxy-note` in `components.css`.
 * Displays the exact approved attribution label (`Recorded on behalf of <Department> (Prototype)`)
 * so System Admin is never presented as the original departmental decision-maker.
 */
@Component({
  selector: 'app-proxy-decision-banner',
  imports: [AppIconComponent],
  template: `
    <div class="proxy-note" role="note">
      <app-icon name="info" size="sm" />
      <div class="min-w-0 flex-1">
        <strong class="block">{{ attributionLabel() }}</strong>
        <span>
          {{
            detail() ||
              'Record the decision communicated by the responsible department. The original decision-maker, date, and your Admin identity are preserved in the audit trail.'
          }}
        </span>
      </div>
    </div>
  `,
})
export class ProxyDecisionBannerComponent {
  readonly department = input.required<ProxyDepartmentKey>();
  readonly detail = input<string>('');

  protected readonly attributionLabel = computed(
    () => PROXY_DEPARTMENT_LABELS[this.department()],
  );
}
