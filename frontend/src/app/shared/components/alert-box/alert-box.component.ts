import { Component, computed, input } from '@angular/core';
import { AppIconComponent } from '../app-icon/app-icon.component';
import { IconName } from '../app-icon/icon-paths';

export type AlertTone = 'success' | 'warning' | 'danger' | 'info';

const DEFAULT_ALERT_ICON: Readonly<Record<AlertTone, IconName>> = {
  success: 'check',
  warning: 'alert',
  danger: 'alert',
  info: 'info',
};

@Component({
  selector: 'app-alert-box',
  imports: [AppIconComponent],
  template: `
    <div [class]="'alert t-' + tone()" [attr.role]="tone() === 'danger' ? 'alert' : 'status'">
      <app-icon [name]="resolvedIcon()" />
      <div class="min-w-0 flex-1">
        @if (title()) {
          <strong>{{ title() }}</strong>
        }
        @if (message()) {
          <span>{{ message() }}</span>
        }
        <ng-content />
      </div>
    </div>
  `,
})
export class AlertBoxComponent {
  readonly tone = input<AlertTone>('info');
  readonly title = input<string>('');
  readonly message = input<string>('');
  readonly icon = input<IconName | null>(null);

  protected readonly resolvedIcon = computed<IconName>(
    () => this.icon() ?? DEFAULT_ALERT_ICON[this.tone()],
  );
}
