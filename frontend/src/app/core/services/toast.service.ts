import { Injectable, signal } from '@angular/core';
import { StatusTone } from '../../shared/components/status-badge/status-map';

export interface ToastItem {
  readonly id: number;
  readonly message: string;
  readonly tone: StatusTone;
  readonly title?: string;
}

/**
 * Non-blocking toast feedback queue (6s auto-dismiss).
 * Never emit success toasts for backend actions that did not actually complete.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;
  private readonly itemsSignal = signal<readonly ToastItem[]>([]);

  readonly items = this.itemsSignal.asReadonly();

  show(message: string, tone: StatusTone = 'success', title = '', durationMs = 6000): number {
    const id = this.nextId++;
    const item: ToastItem = { id, message, tone, title: title || undefined };
    this.itemsSignal.update((list) => [...list, item]);

    if (durationMs > 0) {
      setTimeout(() => this.dismiss(id), durationMs);
    }
    return id;
  }

  dismiss(id: number): void {
    this.itemsSignal.update((list) => list.filter((t) => t.id !== id));
  }

  clear(): void {
    this.itemsSignal.set([]);
  }
}
