import { Routes } from '@angular/router';

export const FORBIDDEN_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./forbidden.component').then((m) => m.ForbiddenComponent),
    title: 'Access denied · NUST HMS',
  },
];

export const NOT_FOUND_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./not-found.component').then((m) => m.NotFoundComponent),
    title: 'Page not found · NUST HMS',
  },
];
