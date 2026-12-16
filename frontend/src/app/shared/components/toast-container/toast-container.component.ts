import { Component, inject } from '@angular/core';
import { ToastService } from '../../../core/services/toast.service';
import { AppIconComponent } from '../app-icon/app-icon.component';
import { StatusTone, TONE_ICON } from '../status-badge/status-map';

const TONE_FG: Readonly<Record<StatusTone, string>> = {
  success: 'var(--ok-fg)',
  warning: 'var(--warn-fg)',
  danger: 'var(--err-fg)',
  info: 'var(--info-fg)',
  neutral: 'var(--neu-fg)',
};

const TONE_BD: Readonly<Record<StatusTone, string>> = {
  success: 'var(--ok-bd)',
  warning: 'var(--warn-bd)',
  danger: 'var(--err-bd)',
  info: 'var(--info-bd)',
  neutral: 'var(--neu-bd)',
};

@Component({
  selector: 'app-toast-container',
  imports: [AppIconComponent],
  template: `
    <div class="toasts" aria-live="polite">
      @for (item of toastService.items(); track item.id) {
        <div
          class="toast"
          [attr.role]="item.tone === 'danger' ? 'alert' : 'status'"
          [style.borderColor]="borderFor(item.tone)"
        >
          <span [style.color]="fgFor(item.tone)">
            <app-icon [name]="iconFor(item.tone)" />
          </span>
          <div class="flex-1 min-w-0">
            @if (item.title) {
              <strong class="block text-[#142F50]">{{ item.title }}</strong>
            }
            <span>{{ item.message }}</span>
          </div>
          <button
            type="button"
            class="btn btn-ghost btn-icon btn-sm"
            style="min-height: 28px; width: 28px; margin: -4px -6px 0 0"
            aria-label="Dismiss notification"
            (click)="toastService.dismiss(item.id)"
          >
            <app-icon name="x" size="sm" />
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastContainerComponent {
  protected readonly toastService = inject(ToastService);

  protected iconFor(tone: StatusTone) {
    return TONE_ICON[tone];
  }

  protected fgFor(tone: StatusTone): string {
    return TONE_FG[tone];
  }

  protected borderFor(tone: StatusTone): string {
    return TONE_BD[tone];
  }
}
