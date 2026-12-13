import { Component, computed, inject, input } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ICON_PATHS, IconName } from './icon-paths';

export type IconSize = 'sm' | 'md' | 'lg';

@Component({
  selector: 'app-icon',
  template: `
    <svg
      [class]="svgClass()"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      [innerHTML]="svgContent()"
    ></svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
    }
  `,
})
export class AppIconComponent {
  private readonly sanitizer = inject(DomSanitizer);

  readonly name = input.required<IconName>();
  readonly size = input<IconSize>('md');
  readonly flip = input<boolean>(false);

  protected readonly svgClass = computed(() => {
    const sz = this.size() === 'sm' ? ' ic-sm' : this.size() === 'lg' ? ' ic-lg' : '';
    const fl = this.flip() ? ' flip' : '';
    return `ic${sz}${fl}`;
  });

  protected readonly svgContent = computed<SafeHtml>(() => {
    const raw = ICON_PATHS[this.name()] ?? ICON_PATHS.dash;
    return this.sanitizer.bypassSecurityTrustHtml(raw);
  });
}
