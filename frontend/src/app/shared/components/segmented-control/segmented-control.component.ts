import { Component, input, model } from '@angular/core';

export interface SegmentedOption {
  readonly value: string;
  readonly label: string;
  readonly count?: number;
  readonly disabled?: boolean;
}

@Component({
  selector: 'app-segmented-control',
  template: `
    <div class="seg" role="group" [attr.aria-label]="ariaLabel()">
      @for (opt of options(); track opt.value) {
        <button
          type="button"
          [disabled]="opt.disabled ?? false"
          [attr.aria-pressed]="value() === opt.value"
          (click)="value.set(opt.value)"
        >
          {{ opt.label }}@if (opt.count !== undefined) { ({{ opt.count }}) }
        </button>
      }
    </div>
  `,
})
export class SegmentedControlComponent {
  readonly options = input.required<readonly SegmentedOption[]>();
  readonly ariaLabel = input<string>('View filter');
  readonly value = model.required<string>();
}
