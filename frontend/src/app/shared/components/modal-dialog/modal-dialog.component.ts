import { Component, computed, input, output } from '@angular/core';
import { DialogModule } from 'primeng/dialog';
import { DialogTone } from '../../../core/services/confirm-dialog.service';
import { AppIconComponent } from '../app-icon/app-icon.component';
import { IconName } from '../app-icon/icon-paths';

const TONE_STYLES: Readonly<Record<DialogTone, { bg: string; fg: string; icon: IconName }>> = {
  danger: { bg: 'var(--err-bg)', fg: 'var(--err-fg)', icon: 'alert' },
  warning: { bg: 'var(--warn-bg)', fg: 'var(--warn-fg)', icon: 'alert' },
  info: { bg: 'var(--info-bg)', fg: 'var(--info-fg)', icon: 'info' },
  success: { bg: 'var(--ok-bg)', fg: 'var(--ok-fg)', icon: 'check' },
};

/**
 * Reusable accessible modal dialog powered by PrimeNG Dialog (`p-dialog`)
 * styled to match the approved NUST HMS prototype dialog anatomy.
 */
@Component({
  selector: 'app-modal-dialog',
  imports: [DialogModule, AppIconComponent],
  template: `
    <p-dialog
      [visible]="visible()"
      (visibleChange)="onVisibleChange($event)"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [closable]="dismissible()"
      [dismissableMask]="dismissible()"
      [closeOnEscape]="dismissible()"
      [style]="dialogStyle()"
      [breakpoints]="{ '640px': 'calc(100vw - 32px)' }"
    >
      <ng-template #header>
        <div class="flex items-start gap-3.5 min-w-0 pr-2">
          @if (toneMeta(); as meta) {
            <span
              class="dialog-icon"
              [style.background]="meta.bg"
              [style.color]="meta.fg"
            >
              <app-icon [name]="iconName() ?? meta.icon" />
            </span>
          }
          <div class="min-w-0 pt-1">
            <h2 class="m-0">{{ title() }}</h2>
            @if (subtitle()) {
              <p class="help mt-0.5">{{ subtitle() }}</p>
            }
          </div>
        </div>
      </ng-template>

      <div class="flex flex-col gap-3">
        <ng-content />
      </div>

      <ng-template #footer>
        <div class="flex flex-wrap justify-end gap-2 w-full">
          <ng-content select="[footer]" />
        </div>
      </ng-template>
    </p-dialog>
  `,
})
export class ModalDialogComponent {
  readonly visible = input.required<boolean>();
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly tone = input<DialogTone | null>(null);
  readonly iconName = input<IconName | null>(null);
  readonly wide = input<boolean>(false);
  readonly dismissible = input<boolean>(true);

  readonly closed = output<void>();

  protected readonly toneMeta = computed(() => {
    const t = this.tone();
    return t ? TONE_STYLES[t] : null;
  });

  protected readonly dialogStyle = computed(() => ({
    width: this.wide() ? '640px' : '460px',
    maxWidth: 'calc(100vw - 32px)',
  }));

  protected onVisibleChange(nextVisible: boolean): void {
    if (!nextVisible) {
      this.closed.emit();
    }
  }
}
