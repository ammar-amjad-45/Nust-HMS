import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * KPI / metric summary card.
 * Per Stage 1 Design System: never renders decorative trend arrows.
 */
@Component({
  selector: 'app-kpi-stat-card',
  imports: [RouterLink],
  template: `
    @if (route()) {
      <a class="card stat" [routerLink]="route()">
        <span class="k">{{ label() }}</span>
        <span class="v" [class.text]="isTextValue()">{{ value() }}</span>
        @if (subtext()) {
          <span class="help">{{ subtext() }}</span>
        }
      </a>
    } @else {
      <div class="card stat">
        <span class="k">{{ label() }}</span>
        <span class="v" [class.text]="isTextValue()">{{ value() }}</span>
        @if (subtext()) {
          <span class="help">{{ subtext() }}</span>
        }
      </div>
    }
  `,
})
export class KpiStatCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly subtext = input<string>('');
  readonly route = input<string | readonly string[] | null>(null);
  readonly isTextValue = input<boolean>(false);
}
