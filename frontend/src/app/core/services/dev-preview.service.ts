import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { PortalType } from '../models/api.models';

const PREVIEW_STORAGE_KEY = 'nust-hms-dev-preview-portal';

function isValidPortal(value: string | null): value is PortalType {
  return value === 'student' || value === 'manager' || value === 'admin';
}

/**
 * Strictly development-only UI shell preview state.
 *
 * Isolation guarantees:
 * - Automatically disabled in production builds (`environment.enableDevPreview === false`).
 * - Completely separate from `AuthService`: never creates fake authenticated users,
 *   never mints or stores JWT/access/refresh tokens, and never mutates auth state.
 * - Protected API calls are blocked by `apiInterceptor` while preview mode is active.
 */
@Injectable({ providedIn: 'root' })
export class DevPreviewService {
  private readonly router = inject(Router);

  readonly isEnabled: boolean = environment.enableDevPreview === true;

  private readonly portalSignal = signal<PortalType | null>(this.readInitialPortal());

  readonly activePortal = computed<PortalType | null>(() =>
    this.isEnabled ? this.portalSignal() : null,
  );

  readonly isActive = computed<boolean>(() => this.activePortal() !== null);

  readonly previewRoleLabel = computed<string>(() => {
    switch (this.activePortal()) {
      case 'student':
        return 'Student (Preview)';
      case 'manager':
        return 'Hostel Manager (Preview)';
      case 'admin':
        return 'System Admin (Preview)';
      default:
        return '';
    }
  });

  enterPreview(portal: PortalType): void {
    if (!this.isEnabled) {
      return;
    }
    this.portalSignal.set(portal);
    this.persistPortal(portal);
    void this.router.navigateByUrl(`/${portal}/dashboard`);
  }

  clearPreview(): void {
    this.portalSignal.set(null);
    this.persistPortal(null);
  }

  exitPreview(): void {
    this.clearPreview();
    void this.router.navigate(['/login'], { replaceUrl: true });
  }

  private readInitialPortal(): PortalType | null {
    if (!environment.enableDevPreview) {
      return null;
    }
    try {
      const stored = window.sessionStorage.getItem(PREVIEW_STORAGE_KEY);
      return isValidPortal(stored) ? stored : null;
    } catch {
      return null;
    }
  }

  private persistPortal(portal: PortalType | null): void {
    if (!this.isEnabled) {
      return;
    }
    try {
      if (portal) {
        window.sessionStorage.setItem(PREVIEW_STORAGE_KEY, portal);
      } else {
        window.sessionStorage.removeItem(PREVIEW_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access errors in restricted modes.
    }
  }
}
