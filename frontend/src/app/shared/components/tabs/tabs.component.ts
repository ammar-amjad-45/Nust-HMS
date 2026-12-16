import { Component, ElementRef, input, model, viewChildren } from '@angular/core';
import { AppIconComponent } from '../app-icon/app-icon.component';
import { IconName } from '../app-icon/icon-paths';

export interface TabOption {
  readonly key: string;
  readonly label: string;
  readonly icon?: IconName;
  readonly count?: number;
}

@Component({
  selector: 'app-tabs',
  imports: [AppIconComponent],
  template: `
    <div class="tabs" role="tablist" [attr.aria-label]="ariaLabel()" (keydown)="onKeydown($event)">
      @for (tab of tabs(); track tab.key) {
        <button
          #tabBtn
          type="button"
          class="tab"
          role="tab"
          [id]="'tab-' + tab.key"
          [attr.aria-selected]="activeKey() === tab.key"
          [attr.tabindex]="activeKey() === tab.key ? 0 : -1"
          (click)="activeKey.set(tab.key)"
        >
          @if (tab.icon) {
            <app-icon [name]="tab.icon" size="sm" />
          }
          <span>{{ tab.label }}</span>
          @if (tab.count !== undefined) {
            <span class="nav-count" style="margin-left: 2px">{{ tab.count }}</span>
          }
        </button>
      }
    </div>
  `,
})
export class TabsComponent {
  readonly tabs = input.required<readonly TabOption[]>();
  readonly ariaLabel = input<string>('Sections');
  readonly activeKey = model.required<string>();

  private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('tabBtn');

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    const list = this.tabs();
    if (!list.length) {
      return;
    }
    event.preventDefault();
    const currentIndex = list.findIndex((t) => t.key === this.activeKey());
    const delta = event.key === 'ArrowRight' ? 1 : list.length - 1;
    const nextIndex = (Math.max(0, currentIndex) + delta) % list.length;
    this.activeKey.set(list[nextIndex].key);
    this.tabButtons()[nextIndex]?.nativeElement.focus();
  }
}
