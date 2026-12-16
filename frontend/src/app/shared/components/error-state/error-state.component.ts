import { Component, input, output } from '@angular/core';
import { AppIconComponent } from '../app-icon/app-icon.component';

@Component({
  selector: 'app-error-state',
  imports: [AppIconComponent],
  template: `
    <div class="empty" role="alert">
      <span
        class="empty-icon"
        style="background: var(--err-bg); color: var(--err-fg)"
      >
        <app-icon name="alert" size="lg" />
      </span>
      <h3>{{ title() }}</h3>
      <p class="muted" style="max-width: 440px">{{ message() }}</p>
      @if (showRetry()) {
        <button type="button" class="btn btn-secondary btn-sm" (click)="retry.emit()">
          <app-icon name="refresh" size="sm" />
          {{ retryLabel() }}
        </button>
      }
    </div>
  `,
})
export class ErrorStateComponent {
  readonly title = input<string>('Unable to load data');
  readonly message = input<string>(
    'The server could not be reached or returned an error. Try again.',
  );
  readonly showRetry = input<boolean>(true);
  readonly retryLabel = input<string>('Try again');
  readonly retry = output<void>();
}
