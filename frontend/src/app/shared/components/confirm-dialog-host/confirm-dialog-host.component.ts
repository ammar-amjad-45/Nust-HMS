import { Component, inject } from '@angular/core';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { ModalDialogComponent } from '../modal-dialog/modal-dialog.component';

@Component({
  selector: 'app-confirm-dialog-host',
  imports: [ModalDialogComponent],
  template: `
    @if (dialogService.pending(); as pending) {
      <app-modal-dialog
        [visible]="true"
        [title]="pending.options.title"
        [tone]="pending.options.tone"
        [iconName]="pending.options.iconName ?? null"
        (closed)="dialogService.complete(false)"
      >
        <p>{{ pending.options.message }}</p>
        @if (pending.options.details) {
          <p class="help">{{ pending.options.details }}</p>
        }

        <ng-container footer>
          <button
            type="button"
            class="btn btn-secondary"
            (click)="dialogService.complete(false)"
          >
            {{ pending.options.cancelLabel }}
          </button>
          <button
            type="button"
            [class]="pending.options.danger ? 'btn btn-danger' : 'btn btn-primary'"
            (click)="dialogService.complete(true)"
          >
            {{ pending.options.confirmLabel }}
          </button>
        </ng-container>
      </app-modal-dialog>
    }
  `,
})
export class ConfirmDialogHostComponent {
  protected readonly dialogService = inject(ConfirmDialogService);
}
