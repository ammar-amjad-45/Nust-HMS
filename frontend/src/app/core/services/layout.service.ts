import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { UserRole } from '../models/api.models';

export interface LayoutState {
  readonly width: number;
  readonly isDrawer: boolean;
  readonly isNarrow: boolean;
  readonly isBottomNav: boolean;
}

/**
 * Responsive breakpoint service mirroring the approved prototype's layout classes:
 * - `.is-drawer`    below 1024px (sidebar becomes a slide-out drawer)
 * - `.is-narrow`    below 768px (cards stack, tables become row cards, compact header)
 * - `.is-bottomnav` Student role below 768px (5-tab mobile bottom navigation)
 */
@Injectable({ providedIn: 'root' })
export class LayoutService {
  private readonly document = inject(DOCUMENT);
  private readonly widthSignal = signal<number>(
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  private readonly roleSignal = signal<UserRole | null>(null);

  readonly isDrawer = computed(() => this.widthSignal() < environment.breakpoints.drawer);
  readonly isNarrow = computed(
    () => this.widthSignal() < environment.breakpoints.studentBottomNav,
  );
  readonly isBottomNav = computed(
    () => this.roleSignal() === 'student' && this.isNarrow(),
  );

  readonly state = computed<LayoutState>(() => ({
    width: this.widthSignal(),
    isDrawer: this.isDrawer(),
    isNarrow: this.isNarrow(),
    isBottomNav: this.isBottomNav(),
  }));

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => {
        this.widthSignal.set(window.innerWidth);
      });
    }

    effect(() => {
      const body = this.document?.body;
      if (!body) {
        return;
      }
      body.classList.toggle('is-drawer', this.isDrawer());
      body.classList.toggle('is-narrow', this.isNarrow());
      body.classList.toggle('is-bottomnav', this.isBottomNav());
    });
  }

  setRole(role: UserRole | null): void {
    this.roleSignal.set(role);
  }
}
