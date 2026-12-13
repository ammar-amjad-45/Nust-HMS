import { Component, input } from '@angular/core';
import { AppIconComponent } from '../app-icon/app-icon.component';
import { IconName } from '../app-icon/icon-paths';

@Component({
  selector: 'app-empty-state',
  imports: [AppIconComponent],
  template: `
    <div class="empty">
      <span class="empty-icon">
        <app-icon [name]="icon()" size="lg" />
      </span>
      <h3>{{ title() }}</h3>
      @if (description()) {
        <p class="muted" style="max-width: 420px">{{ description() }}</p>
      }
      <ng-content />
    </div>
  `,
})
export class EmptyStateComponent {
  readonly icon = input<IconName>('inbox');
  readonly title = input.required<string>();
  readonly description = input<string>('');
}
