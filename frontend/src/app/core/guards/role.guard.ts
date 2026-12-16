import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { PortalType } from '../models/api.models';
import { DevPreviewService } from '../services/dev-preview.service';

export function portalGuard(expectedPortal: PortalType): CanActivateFn {
  return async (_route, state) => {
    const auth = inject(AuthService);
    const devPreview = inject(DevPreviewService);
    const router = inject(Router);

    // Strictly development-only UI preview check (unreachable in production builds).
    if (environment.enableDevPreview && devPreview.isActive() && !auth.isAuthenticated()) {
      return devPreview.activePortal() === expectedPortal
        ? true
        : router.createUrlTree(['/403']);
    }

    await auth.ensureSessionInitialized();

    if (!auth.isAuthenticated()) {
      return router.createUrlTree(['/login'], {
        queryParams: state.url && state.url !== '/' ? { returnUrl: state.url } : undefined,
      });
    }

    if (auth.currentPortal() !== expectedPortal) {
      return router.createUrlTree(['/403']);
    }

    return true;
  };
}

export const confidentialComplaintsGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  await auth.ensureSessionInitialized();

  if (!auth.isAuthenticated()) {
    return router.createUrlTree(['/login']);
  }

  if (!auth.hasConfidentialAccess()) {
    return router.createUrlTree(['/403']);
  }

  return true;
};
