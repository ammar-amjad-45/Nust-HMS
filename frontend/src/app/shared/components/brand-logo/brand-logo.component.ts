import { Component, computed, input } from '@angular/core';
import { environment } from '../../../../environments/environment';

export type BrandLogoVariant = 'navbar' | 'hero';

/**
 * Reusable circular NUST emblem badge with a crisp white backing
 * so dark crest details stay legible on dark teal headers and light surfaces.
 */
@Component({
  selector: 'app-brand-logo',
  template: `
    <div [class]="containerClass()">
      <img
        [src]="env.logoAssetPath"
        alt="NUST logo"
        loading="eager"
        fetchpriority="high"
        decoding="async"
        class="w-full h-full object-contain select-none"
      />
    </div>
  `,
})
export class BrandLogoComponent {
  readonly variant = input<BrandLogoVariant>('navbar');

  protected readonly env = environment;

  protected readonly containerClass = computed(() =>
    this.variant() === 'hero'
      ? 'h-14 w-14 sm:h-16 sm:w-16 rounded-full bg-white p-1 shrink-0 aspect-square shadow-sm ring-1 ring-slate-200/90 overflow-hidden flex items-center justify-center'
      : 'h-8 w-8 sm:h-9 sm:w-9 rounded-full bg-white p-0.5 shrink-0 aspect-square shadow-sm ring-1 ring-white/80 overflow-hidden flex items-center justify-center',
  );
}
