import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import { SelectedFileAttachment } from '../../../core/models/student.models';
import { AppIconComponent } from '../app-icon/app-icon.component';

/**
 * Reusable local file selector matching the approved prototype `.file-drop` / `.file-list` styling.
 * Used strictly for permitted document/photo attachment fields (never for student payment proof).
 */
@Component({
  selector: 'app-file-drop-input',
  imports: [AppIconComponent],
  template: `
    <div class="stack" style="gap: 8px">
      <input
        #fileInput
        type="file"
        class="sr-only"
        [id]="inputId() || null"
        [attr.accept]="accept() || null"
        [multiple]="multiple()"
        [disabled]="disabled()"
        (change)="onFileSelected($event)"
      />

      <button
        type="button"
        class="file-drop text-left w-full"
        [disabled]="disabled()"
        (click)="openPicker()"
      >
        <app-icon name="upload" />
        <div class="min-w-0 flex-1">
          <div class="text-[13px] font-medium text-[#142F50]">{{ promptText() }}</div>
          <div class="help">{{ hintText() }}</div>
        </div>
      </button>

      @if (files().length > 0) {
        <div class="file-list" aria-live="polite">
          @for (item of files(); track item.name + '-' + $index; let i = $index) {
            <div class="file-item">
              <app-icon name="file" size="sm" />
              <div class="min-w-0 flex-1">
                <div class="text-[13px] font-medium text-[#142F50] truncate">{{ item.name }}</div>
                <div class="help">{{ formatBytes(item.sizeBytes) }}</div>
              </div>
              <button
                type="button"
                class="btn btn-ghost btn-sm"
                [attr.aria-label]="'Remove ' + item.name"
                (click)="removeAt(i)"
              >
                <app-icon name="x" size="sm" />
                Remove
              </button>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class FileDropInputComponent {
  readonly inputId = input<string>('');
  readonly accept = input<string>('');
  readonly multiple = input<boolean>(true);
  readonly disabled = input<boolean>(false);
  readonly promptText = input<string>('Choose file(s) to attach');
  readonly hintText = input<string>('PDF, JPG, or PNG');
  readonly files = input<readonly SelectedFileAttachment[]>([]);

  readonly filesChange = output<readonly SelectedFileAttachment[]>();

  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  protected openPicker(): void {
    this.fileInput()?.nativeElement.click();
  }

  protected onFileSelected(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const selected = inputEl.files ? Array.from(inputEl.files) : [];
    if (selected.length === 0) {
      return;
    }

    const mapped: SelectedFileAttachment[] = selected.map((file) => ({
      name: file.name,
      sizeBytes: file.size,
      mimeType: file.type || 'application/octet-stream',
      file,
    }));

    const next = this.multiple() ? [...this.files(), ...mapped] : mapped.slice(0, 1);
    this.filesChange.emit(next);
    inputEl.value = '';
  }

  protected removeAt(index: number): void {
    const next = this.files().filter((_, i) => i !== index);
    this.filesChange.emit(next);
  }

  protected formatBytes(bytes: number): string {
    if (bytes < 1024) {
      return `${bytes} B`;
    }
    if (bytes < 1024 * 1024) {
      return `${Math.round(bytes / 102.4) / 10} KB`;
    }
    return `${Math.round(bytes / (1024 * 102.4)) / 10} MB`;
  }
}
