import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { portalGuard } from './core/guards/role.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'login',
  },
  {
    path: 'login',
    loadChildren: () => import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
  },
  {
    path: 'student',
    canActivate: [authGuard, portalGuard('student')],
    loadChildren: () =>
      import('./features/student/student.routes').then((m) => m.STUDENT_ROUTES),
  },
  {
    path: 'manager',
    canActivate: [authGuard, portalGuard('manager')],
    loadChildren: () =>
      import('./features/manager/manager.routes').then((m) => m.MANAGER_ROUTES),
  },
  {
    path: 'admin',
    canActivate: [authGuard, portalGuard('admin')],
    loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
  },
  {
    path: 'design-system',
    loadComponent: () =>
      import('./features/design-system/design-system.component').then(
        (m) => m.DesignSystemComponent,
      ),
    title: 'Design System & Components · NUST HMS',
  },
  {
    path: '403',
    loadChildren: () =>
      import('./features/errors/errors.routes').then((m) => m.FORBIDDEN_ROUTES),
  },
  {
    path: '**',
    loadChildren: () =>
      import('./features/errors/errors.routes').then((m) => m.NOT_FOUND_ROUTES),
  },
];
