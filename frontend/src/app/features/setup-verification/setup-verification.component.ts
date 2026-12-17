import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { TagModule } from 'primeng/tag';
import { environment } from '../../../environments/environment';
import { BrandLogoComponent } from '../../shared/components/brand-logo/brand-logo.component';

@Component({
  selector: 'app-setup-verification',
  imports: [RouterLink, ButtonModule, CardModule, TagModule, BrandLogoComponent],
  template: `
    <div class="min-h-screen flex flex-col bg-[#F4F6F8]">
      <header class="h-16 bg-[#075580] text-white flex items-center justify-between px-4 md:px-6 shadow-xs">
        <div class="flex items-center gap-2.5 min-w-0">
          <app-brand-logo variant="navbar" />
          <span class="h-7 w-px bg-white/30" aria-hidden="true"></span>
          <span class="text-lg font-semibold truncate whitespace-nowrap">{{ env.appName }}</span>
        </div>
        <p-tag value="Phase 2 Verified" severity="info" />
      </header>

      <main class="flex-1 max-w-4xl w-full mx-auto px-4 py-8 flex flex-col gap-6">
        <div class="flex flex-col gap-1">
          <h1 class="text-2xl font-semibold text-[#142F50] m-0">
            Frontend Project Setup Verification
          </h1>
          <p class="text-sm text-[#5B6675] m-0">
            Angular standalone application, PrimeNG, PrimeIcons, Tailwind CSS, Router, and HttpClient configuration check.
          </p>
        </div>

        <p-card>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div class="flex items-start gap-3 p-3 rounded-lg border border-[#DDE3EA] bg-[#F8FAFB]">
              <i class="pi pi-check-circle text-[#146C43] text-lg mt-0.5" aria-hidden="true"></i>
              <div>
                <div class="font-semibold text-[#142F50]">API Configuration</div>
                <div class="text-[#5B6675] font-mono text-xs mt-1">
                  Base prefix: {{ env.apiBaseUrl }}
                </div>
              </div>
            </div>

            <div class="flex items-start gap-3 p-3 rounded-lg border border-[#DDE3EA] bg-[#F8FAFB]">
              <i class="pi pi-sliders-h text-[#075580] text-lg mt-0.5" aria-hidden="true"></i>
              <div>
                <div class="font-semibold text-[#142F50]">Responsive Breakpoints</div>
                <div class="text-[#5B6675] text-xs mt-1">
                  Drawer &lt; {{ env.breakpoints.drawer }}px · Student bottom nav &lt; {{ env.breakpoints.studentBottomNav }}px
                </div>
              </div>
            </div>

            <div class="flex items-start gap-3 p-3 rounded-lg border border-[#DDE3EA] bg-[#F8FAFB]">
              <i class="pi pi-shield text-[#1F497D] text-lg mt-0.5" aria-hidden="true"></i>
              <div>
                <div class="font-semibold text-[#142F50]">Lazy-Loaded Portal Prefixes</div>
                <div class="text-[#5B6675] font-mono text-xs mt-1">
                  /login · /student · /manager · /admin
                </div>
              </div>
            </div>

            <div class="flex items-start gap-3 p-3 rounded-lg border border-[#DDE3EA] bg-[#F8FAFB]">
              <i class="pi pi-database text-[#05776B] text-lg mt-0.5" aria-hidden="true"></i>
              <div>
                <div class="font-semibold text-[#142F50]">Dev Fixtures Status</div>
                <div class="text-[#5B6675] text-xs mt-1">
                  {{ env.enableDevFixtures ? 'Enabled' : 'Disabled by default (zero seeded operational records)' }}
                </div>
              </div>
            </div>
          </div>

          <div class="mt-6 pt-4 border-t border-[#EEF1F4] flex flex-wrap items-center gap-3">
            <p-button
              label="Test Signal State"
              icon="pi pi-bolt"
              (onClick)="incrementCheck()"
            />
            <a routerLink="/login">
              <p-button
                label="Verify Lazy Route (/login)"
                icon="pi pi-sign-in"
                severity="secondary"
                [outlined]="true"
              />
            </a>
            <span class="text-xs text-[#5B6675]">
              Interactive check count: <strong class="text-[#142F50]">{{ checkCount() }}</strong>
            </span>
          </div>
        </p-card>
      </main>
    </div>
  `,
})
export class SetupVerificationComponent {
  protected readonly env = environment;
  protected readonly checkCount = signal(0);

  protected incrementCheck(): void {
    this.checkCount.update((v) => v + 1);
  }
}
