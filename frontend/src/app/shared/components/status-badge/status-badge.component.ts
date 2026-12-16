import { Component, computed, input } from '@angular/core';
import { AppIconComponent } from '../app-icon/app-icon.component';
import { IconName } from '../app-icon/icon-paths';
import { StatusTone, TONE_ICON, toneForStatus } from './status-map';

@Component({
  selector: 'app-status-badge',
  imports: [AppIconComponent],
  template: `
    <span [class]="badgeClass()" [attr.title]="tooltip() || null">
      <app-icon [name]="resolvedIcon()" size="sm" />
      {{ label() }}
    </span>
  `,
})
export class StatusBadgeComponent {
  readonly label = input.required<string>();
  readonly tone = input<StatusTone | null>(null);
  readonly icon = input<IconName | null>(null);
  readonly small = input<boolean>(false);
  readonly tooltip = input<string>('');

  protected readonly resolvedTone = computed<StatusTone>(
    () => this.tone() ?? toneForStatus(this.label()),
  );

  protected readonly resolvedIcon = computed<IconName>(
    () => this.icon() ?? TONE_ICON[this.resolvedTone()],
  );

  protected readonly badgeClass = computed(
    () => `badge t-${this.resolvedTone()}${this.small() ? ' badge-sm' : ''}`,
  );
}
