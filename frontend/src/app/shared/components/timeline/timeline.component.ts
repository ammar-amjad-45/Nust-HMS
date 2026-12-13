import { Component, input } from '@angular/core';
import { AppIconComponent } from '../app-icon/app-icon.component';

export interface TimelineEntry {
  readonly timestamp: string;
  readonly actor: string;
  readonly role?: string;
  readonly text: string;
  readonly note?: string;
}

@Component({
  selector: 'app-timeline',
  imports: [AppIconComponent],
  template: `
    @if (entries().length === 0) {
      <p class="help">{{ emptyText() }}</p>
    } @else {
      <ol class="timeline">
        @for (entry of entries(); track $index; let last = $last) {
          <li [class.latest]="last">
            <span class="tl-dot" aria-hidden="true">
              <app-icon [name]="last ? 'dash' : 'check'" size="sm" />
            </span>
            <div class="min-w-0 flex-1">
              <div class="font-semibold text-[#142F50]">{{ entry.text }}</div>
              @if (entry.note) {
                <div class="text-[13px] leading-5">{{ entry.note }}</div>
              }
              <div class="help">
                {{ entry.actor }}@if (entry.role) { · {{ entry.role }} } · {{ entry.timestamp }}
              </div>
            </div>
          </li>
        }
      </ol>
    }
  `,
})
export class TimelineComponent {
  readonly entries = input<readonly TimelineEntry[]>([]);
  readonly emptyText = input<string>('No history recorded yet.');
}
