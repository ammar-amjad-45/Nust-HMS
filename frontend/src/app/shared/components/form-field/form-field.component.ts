import { Component, input } from '@angular/core';
import { AppIconComponent } from '../app-icon/app-icon.component';

@Component({
  selector: 'app-form-field',
  imports: [AppIconComponent],
  host: {
    '[class.full]': 'fullWidth()',
  },
  template: `
    <div class="field" [class.full]="fullWidth()">
      <label class="label" [attr.for]="forId() || null">
        {{ label() }}
        @if (required()) {
          <span class="req" aria-hidden="true">*</span>
        }
      </label>

      <ng-content />

      @if (helpText() && !error()) {
        <span class="help" [id]="forId() ? forId() + '-help' : null">{{ helpText() }}</span>
      }

      @if (error()) {
        <div class="field-error" role="alert" [id]="forId() ? forId() + '-error' : null">
          <app-icon name="alert" size="sm" />
          <span>{{ error() }}</span>
        </div>
      }
    </div>
  `,
})
export class FormFieldComponent {
  readonly label = input.required<string>();
  readonly forId = input<string>('');
  readonly required = input<boolean>(false);
  readonly helpText = input<string>('');
  readonly error = input<string>('');
  readonly fullWidth = input<boolean>(false);
}
