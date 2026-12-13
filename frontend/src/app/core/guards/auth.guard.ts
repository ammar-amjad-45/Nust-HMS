import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { DevPreviewService } from '../services/dev-preview.service';

export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const devPreview = inject(DevPreviewService);
  const router = inject(Router);

  // Strictly development-only UI preview bypass (unreachable in production builds).
  if (environment.enableDevPreview && devPreview.isActive() && !auth.isAuthenticated()) {
    return true;
  }

  await auth.ensureSessionInitialized();

  if (auth.isAuthenticated()) {
    return true;
  }

  return router.createUrlTree(['/login'], {
    queryParams: state.url && state.url !== '/' ? { returnUrl: state.url } : undefined,
  });
};

export const guestOnlyGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const devPreview = inject(DevPreviewService);
  const router = inject(Router);

  // Allow navigating back to /login while inspecting a development preview.
  if (environment.enableDevPreview && devPreview.isActive() && !auth.isAuthenticated()) {
    return true;
  }

  await auth.ensureSessionInitialized();

  if (auth.isAuthenticated()) {
    return router.createUrlTree([auth.homeRouteForUser()]);
  }

  return true;
};
