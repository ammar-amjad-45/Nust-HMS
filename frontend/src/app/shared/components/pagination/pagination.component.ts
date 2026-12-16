import { Component, computed, input, output } from '@angular/core';
import { AppIconComponent } from '../app-icon/app-icon.component';

@Component({
  selector: 'app-pagination',
  imports: [AppIconComponent],
  template: `
    @if (total() > 0) {
      <div
        class="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[#EEF1F4]"
      >
        <span class="help">
          Showing {{ from() }} to {{ to() }} of {{ total() }} {{ noun() }}
        </span>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            [disabled]="page() <= 1"
            aria-label="Previous page"
            (click)="pageChange.emit(page() - 1)"
          >
            <app-icon name="chevl" size="sm" />
            Previous
          </button>
          <span class="help px-1" aria-live="polite">
            Page {{ page() }} of {{ totalPages() }}
          </span>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            [disabled]="page() >= totalPages()"
            aria-label="Next page"
            (click)="pageChange.emit(page() + 1)"
          >
            Next
            <app-icon name="chevr" size="sm" />
          </button>
        </div>
      </div>
    }
  `,
})
export class PaginationComponent {
  readonly page = input.required<number>();
  readonly pageSize = input<number>(10);
  readonly total = input.required<number>();
  readonly noun = input<string>('records');
  readonly pageChange = output<number>();

  protected readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.total() / Math.max(1, this.pageSize()))),
  );

  protected readonly from = computed(() =>
    this.total() === 0 ? 0 : (this.page() - 1) * this.pageSize() + 1,
  );

  protected readonly to = computed(() =>
    Math.min(this.total(), this.page() * this.pageSize()),
  );
}
