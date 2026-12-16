import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  TemplateRef,
  computed,
  contentChild,
  input,
  output,
  signal,
} from '@angular/core';
import { AppIconComponent } from '../app-icon/app-icon.component';
import { IconName } from '../app-icon/icon-paths';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
import { ErrorStateComponent } from '../error-state/error-state.component';
import { LoadingSkeletonComponent } from '../loading-skeleton/loading-skeleton.component';
import { PaginationComponent } from '../pagination/pagination.component';

export interface TableColumn<T> {
  readonly key: string;
  readonly label: string;
  readonly main?: boolean;
  readonly numeric?: boolean;
  readonly sortable?: boolean;
  readonly sortValue?: (row: T) => string | number;
  readonly value?: (row: T) => string;
  readonly subtext?: (row: T) => string;
}

export interface TableFilterOption {
  readonly value: string;
  readonly label: string;
}

export interface TableFilter<T> {
  readonly key: string;
  readonly label: string;
  readonly options: readonly TableFilterOption[];
  readonly predicate?: (row: T, selectedValue: string) => boolean;
}

export interface SortState {
  readonly key: string;
  readonly dir: 'asc' | 'desc';
}

export interface CellTemplateContext<T> {
  $implicit: T;
  row: T;
  column: TableColumn<T>;
}

@Component({
  selector: 'app-data-table',
  imports: [
    NgTemplateOutlet,
    AppIconComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    LoadingSkeletonComponent,
    PaginationComponent,
  ],
  template: `
    <div class="card overflow-hidden">
      @if (searchable() || filters().length > 0) {
        <div class="tbl-toolbar">
          @if (searchable()) {
            <div class="input-group tbl-search">
              <app-icon name="search" />
              <input
                type="search"
                name="tableSearch"
                [value]="searchQuery()"
                [placeholder]="searchPlaceholder()"
                [attr.aria-label]="searchPlaceholder()"
                (input)="onSearchInput($event)"
              />
            </div>
          }

          @for (filter of filters(); track filter.key) {
            <label class="tbl-filter">
              <span class="sr-only">{{ filter.label }}</span>
              <select
                class="control"
                [attr.name]="'filter-' + filter.key"
                [value]="selectedFilters()[filter.key] || ''"
                [attr.aria-label]="filter.label"
                (change)="onFilterChange(filter.key, $event)"
              >
                <option value="">{{ filter.label }}: All</option>
                @for (opt of filter.options; track opt.value) {
                  <option [value]="opt.value">{{ opt.label }}</option>
                }
              </select>
            </label>
          }

          @if (hasActiveFilters()) {
            <button type="button" class="btn btn-ghost btn-sm" (click)="clearFilters()">
              Clear filters
            </button>
          }

          <ng-content select="[toolbar]" />
        </div>
      }

      @if (loading()) {
        <app-loading-skeleton variant="table" [count]="5" />
      } @else if (error()) {
        <app-error-state
          [message]="error()!"
          (retry)="retry.emit()"
        />
      } @else if (processedRows().length === 0) {
        @if (hasActiveFilters()) {
          <app-empty-state
            icon="search"
            title="No matching records"
            description="Try a different search or clear the filters."
          >
            <button type="button" class="btn btn-secondary btn-sm" (click)="clearFilters()">
              Clear filters
            </button>
          </app-empty-state>
        } @else {
          <app-empty-state
            [icon]="emptyIcon()"
            [title]="emptyTitle()"
            [description]="emptyDescription()"
          >
            <ng-content select="[emptyAction]" />
          </app-empty-state>
        }
      } @else {
        <div
          class="table-wrap"
          style="border: 0; border-radius: 0; border-top: 1px solid var(--c-divider)"
        >
          <table
            class="hms-table table-cards"
            [class.table-compact]="compact()"
            [attr.aria-label]="ariaLabel()"
          >
            <thead>
              <tr>
                @for (col of columns(); track col.key) {
                  <th
                    scope="col"
                    [class.num]="col.numeric"
                    [attr.aria-sort]="ariaSortFor(col)"
                  >
                    @if (col.sortable || col.sortValue) {
                      <button
                        type="button"
                        class="th-sort"
                        (click)="toggleSort(col.key)"
                      >
                        <span>{{ col.label }}</span>
                        <app-icon
                          [name]="sortState()?.key === col.key ? 'chevd' : 'sliders'"
                          size="sm"
                          [flip]="sortState()?.key === col.key && sortState()?.dir === 'asc'"
                        />
                      </button>
                    } @else {
                      {{ col.label }}
                    }
                  </th>
                }
              </tr>
            </thead>
            <tbody>
              @for (row of pagedRows(); track trackRow($index, row)) {
                <tr>
                  @for (col of columns(); track col.key) {
                    @if (col.main) {
                      <th
                        scope="row"
                        class="cell-main"
                        [class.num]="col.numeric"
                        [attr.data-l]="col.label"
                      >
                        @if (cellTemplate()) {
                          <ng-container
                            [ngTemplateOutlet]="cellTemplate()!"
                            [ngTemplateOutletContext]="{ $implicit: row, row: row, column: col }"
                          />
                        } @else {
                          <span>{{ col.value ? col.value(row) : '' }}</span>
                          @if (col.subtext && col.subtext(row)) {
                            <span class="sub">{{ col.subtext(row) }}</span>
                          }
                        }
                      </th>
                    } @else {
                      <td
                        [class.num]="col.numeric"
                        [attr.data-l]="col.label"
                      >
                        @if (cellTemplate()) {
                          <ng-container
                            [ngTemplateOutlet]="cellTemplate()!"
                            [ngTemplateOutletContext]="{ $implicit: row, row: row, column: col }"
                          />
                        } @else {
                          <span>{{ col.value ? col.value(row) : '' }}</span>
                          @if (col.subtext && col.subtext(row)) {
                            <span class="sub">{{ col.subtext(row) }}</span>
                          }
                        }
                      </td>
                    }
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>

        <app-pagination
          [page]="safePage()"
          [pageSize]="pageSize()"
          [total]="processedRows().length"
          [noun]="noun()"
          (pageChange)="currentPage.set($event)"
        />
      }
    </div>
  `,
})
export class DataTableComponent<T> {
  readonly rows = input<readonly T[]>([]);
  readonly columns = input.required<readonly TableColumn<T>[]>();
  readonly filters = input<readonly TableFilter<T>[]>([]);
  readonly searchable = input<boolean>(true);
  readonly searchPlaceholder = input<string>('Search');
  readonly searchAccessor = input<((row: T) => string) | null>(null);
  readonly pageSize = input<number>(10);
  readonly compact = input<boolean>(false);
  readonly noun = input<string>('records');
  readonly ariaLabel = input<string>('Data table');
  readonly loading = input<boolean>(false);
  readonly error = input<string | null>(null);
  readonly emptyIcon = input<IconName>('inbox');
  readonly emptyTitle = input<string>('Nothing here yet');
  readonly emptyDescription = input<string>('');
  readonly trackByFn = input<((row: T) => string | number) | null>(null);

  readonly retry = output<void>();

  protected readonly cellTemplate = contentChild<TemplateRef<CellTemplateContext<T>>>('cell');

  protected readonly searchQuery = signal('');
  protected readonly selectedFilters = signal<Record<string, string>>({});
  protected readonly sortState = signal<SortState | null>(null);
  protected readonly currentPage = signal(1);

  protected readonly hasActiveFilters = computed(() => {
    if (this.searchQuery().trim().length > 0) {
      return true;
    }
    return Object.values(this.selectedFilters()).some((v) => v.length > 0);
  });

  protected readonly processedRows = computed<readonly T[]>(() => {
    let result = [...this.rows()];
    const query = this.searchQuery().trim().toLowerCase();

    if (query.length > 0) {
      const accessor = this.searchAccessor();
      result = result.filter((row) => {
        const text = accessor
          ? accessor(row)
          : this.columns()
              .map((c) => `${c.value ? c.value(row) : ''} ${c.subtext ? c.subtext(row) : ''}`)
              .join(' ');
        return text.toLowerCase().includes(query);
      });
    }

    const activeFilters = this.selectedFilters();
    for (const filter of this.filters()) {
      const selected = activeFilters[filter.key];
      if (selected && filter.predicate) {
        result = result.filter((row) => filter.predicate!(row, selected));
      }
    }

    const sort = this.sortState();
    if (sort) {
      const column = this.columns().find((c) => c.key === sort.key);
      if (column) {
        const getter = column.sortValue ?? column.value;
        if (getter) {
          const factor = sort.dir === 'desc' ? -1 : 1;
          result.sort((a, b) => {
            const x = getter(a);
            const y = getter(b);
            return (x < y ? -1 : x > y ? 1 : 0) * factor;
          });
        }
      }
    }

    return result;
  });

  protected readonly safePage = computed(() => {
    const pages = Math.max(1, Math.ceil(this.processedRows().length / Math.max(1, this.pageSize())));
    return Math.min(this.currentPage(), pages);
  });

  protected readonly pagedRows = computed<readonly T[]>(() => {
    const start = (this.safePage() - 1) * this.pageSize();
    return this.processedRows().slice(start, start + this.pageSize());
  });

  protected onSearchInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.searchQuery.set(target.value);
    this.currentPage.set(1);
  }

  protected onFilterChange(key: string, event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.selectedFilters.update((prev) => ({ ...prev, [key]: target.value }));
    this.currentPage.set(1);
  }

  protected clearFilters(): void {
    this.searchQuery.set('');
    this.selectedFilters.set({});
    this.currentPage.set(1);
  }

  protected toggleSort(key: string): void {
    this.sortState.update((current) => {
      if (current?.key === key) {
        return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
      }
      return { key, dir: 'asc' };
    });
  }

  protected ariaSortFor(col: TableColumn<T>): 'ascending' | 'descending' | 'none' | null {
    if (!col.sortable && !col.sortValue) {
      return null;
    }
    const sort = this.sortState();
    if (sort?.key !== col.key) {
      return 'none';
    }
    return sort.dir === 'asc' ? 'ascending' : 'descending';
  }

  protected trackRow(index: number, row: T): string | number {
    const fn = this.trackByFn();
    return fn ? fn(row) : index;
  }
}
