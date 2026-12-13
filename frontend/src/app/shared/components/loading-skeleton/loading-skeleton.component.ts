import { Component, input } from '@angular/core';

export type SkeletonVariant = 'card' | 'kpi-grid' | 'table' | 'list';

@Component({
  selector: 'app-loading-skeleton',
  template: `
    <div aria-busy="true" aria-label="Loading content">
      @switch (variant()) {
        @case ('kpi-grid') {
          <div class="hms-grid">
            @for (i of items(); track i) {
              <div class="card stat" style="gap: 10px">
                <span class="sk" style="width: 48%"></span>
                <span class="sk" style="width: 36%; height: 28px"></span>
                <span class="sk" style="width: 64%"></span>
              </div>
            }
          </div>
        }
        @case ('table') {
          <div class="card card-pad stack" style="gap: 14px">
            <div class="flex gap-3">
              <span class="sk" style="width: 240px; height: 36px"></span>
              <span class="sk" style="width: 150px; height: 36px"></span>
            </div>
            @for (i of items(); track i) {
              <div class="flex items-center gap-4 py-2 border-t border-[#EEF1F4]">
                <span class="sk" style="width: 28%"></span>
                <span class="sk" style="width: 24%"></span>
                <span class="sk" style="width: 18%"></span>
                <span class="sk" style="width: 14%"></span>
              </div>
            }
          </div>
        }
        @case ('list') {
          <div class="card card-pad stack">
            @for (i of items(); track i) {
              <div class="flex items-center gap-3 py-1">
                <span class="sk" style="width: 36px; height: 36px; border-radius: 50%; flex: none"></span>
                <div class="flex-1 stack" style="gap: 6px">
                  <span class="sk" style="width: 55%"></span>
                  <span class="sk" style="width: 35%"></span>
                </div>
              </div>
            }
          </div>
        }
        @default {
          <div class="card card-pad stack">
            <span class="sk" style="width: 40%"></span>
            <span class="sk" style="width: 72%"></span>
            <span class="sk" style="width: 55%"></span>
          </div>
        }
      }
    </div>
  `,
})
export class LoadingSkeletonComponent {
  readonly variant = input<SkeletonVariant>('card');
  readonly count = input<number>(4);

  protected items(): number[] {
    return Array.from({ length: Math.max(1, this.count()) }, (_, idx) => idx);
  }
}
