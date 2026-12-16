import { Injectable, signal } from '@angular/core';
import { IconName } from '../../shared/components/app-icon/icon-paths';

export type DialogTone = 'danger' | 'warning' | 'info' | 'success';

export interface ConfirmDialogOptions {
  readonly title: string;
  readonly message: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly tone?: DialogTone;
  readonly iconName?: IconName;
  readonly danger?: boolean;
  readonly details?: string;
}

interface PendingConfirm {
  readonly options: Required<Pick<ConfirmDialogOptions, 'title' | 'message' | 'confirmLabel' | 'cancelLabel' | 'tone' | 'danger'>> &
    Pick<ConfirmDialogOptions, 'iconName' | 'details'>;
  readonly resolve: (accepted: boolean) => void;
}

/**
 * Promise-based confirmation dialog service matching the approved prototype & Stage 1 patterns.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  private readonly pendingSignal = signal<PendingConfirm | null>(null);

  readonly pending = this.pendingSignal.asReadonly();

  confirm(options: ConfirmDialogOptions): Promise<boolean> {
    const existing = this.pendingSignal();
    if (existing) {
      existing.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      const danger = Boolean(options.danger);
      this.pendingSignal.set({
        options: {
          title: options.title,
          message: options.message,
          confirmLabel: options.confirmLabel ?? 'Confirm',
          cancelLabel: options.cancelLabel ?? 'Cancel',
          tone: danger ? 'danger' : (options.tone ?? 'info'),
          danger,
          iconName: options.iconName,
          details: options.details,
        },
        resolve,
      });
    });
  }

  complete(accepted: boolean): void {
    const current = this.pendingSignal();
    if (!current) {
      return;
    }
    this.pendingSignal.set(null);
    current.resolve(accepted);
  }
}
