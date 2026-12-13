import { Routes } from '@angular/router';
import { guestOnlyGuard } from '../../core/guards/auth.guard';

export const AUTH_ROUTES: Routes = [
  {
    path: '',
    canActivate: [guestOnlyGuard],
    loadComponent: () => import('./login/login.component').then((m) => m.LoginComponent),
    title: 'Sign in · NUST HMS',
  },
];
