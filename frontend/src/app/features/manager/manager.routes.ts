import { Routes } from '@angular/router';
import { ManagerLayoutComponent } from '../../layouts/manager-layout/manager-layout.component';

const loadSection = () =>
  import('../../shared/components/section-landing/section-landing.component').then(
    (m) => m.SectionLandingComponent,
  );

export const MANAGER_ROUTES: Routes = [
  {
    path: '',
    component: ManagerLayoutComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./dashboard/manager-dashboard.component').then(
            (m) => m.ManagerDashboardComponent,
          ),
        title: 'Dashboard · NUST HMS',
      },
      {
        path: 'section/:slug',
        loadComponent: loadSection,
        data: { portal: 'manager' },
        title: 'Section · NUST HMS',
      },
      {
        path: 'activity',
        loadComponent: () =>
          import('./activity/manager-activity.component').then(
            (m) => m.ManagerActivityComponent,
          ),
        title: 'Notifications / Activity · NUST HMS',
      },
      {
        path: 'students',
        loadComponent: () =>
          import('./student-management/manager-students.component').then(
            (m) => m.ManagerStudentsComponent,
          ),
        title: 'Student Management · NUST HMS',
      },
      {
        path: 'rooms',
        loadComponent: () =>
          import('./hostel-management/manager-rooms.component').then(
            (m) => m.ManagerRoomsComponent,
          ),
        title: 'Hostel & Room Management · NUST HMS',
      },
      {
        path: 'allocations',
        loadComponent: () =>
          import('./allocations/manager-allocations.component').then(
            (m) => m.ManagerAllocationsComponent,
          ),
        title: 'Pending Hostel Allocations · NUST HMS',
      },
      {
        path: 'attendance',
        loadComponent: () =>
          import('./attendance/manager-attendance.component').then(
            (m) => m.ManagerAttendanceComponent,
          ),
        title: 'Attendance Management · NUST HMS',
      },
      {
        path: 'leave',
        loadComponent: () =>
          import('./leave/manager-leave.component').then((m) => m.ManagerLeaveComponent),
        title: 'Leave & Out-pass Management · NUST HMS',
      },
      {
        path: 'visitors',
        loadComponent: () =>
          import('./visitors/manager-visitors.component').then(
            (m) => m.ManagerVisitorsComponent,
          ),
        title: 'Visitor Requests · NUST HMS',
      },
      {
        path: 'vehicles',
        loadComponent: () =>
          import('./vehicles/manager-vehicles.component').then(
            (m) => m.ManagerVehiclesComponent,
          ),
        title: 'Vehicle Management · NUST HMS',
      },
      {
        path: 'mess',
        loadComponent: () =>
          import('./mess-billing/manager-mess-billing.component').then(
            (m) => m.ManagerMessBillingComponent,
          ),
        title: 'Mess & Billing Operations · NUST HMS',
      },
      {
        path: 'complaints',
        loadComponent: () =>
          import('./complaints/manager-complaints.component').then(
            (m) => m.ManagerComplaintsComponent,
          ),
        title: 'Complaints Management · NUST HMS',
      },
      {
        path: 'maintenance',
        loadComponent: () =>
          import('./maintenance/manager-maintenance.component').then(
            (m) => m.ManagerMaintenanceComponent,
          ),
        title: 'Maintenance Management · NUST HMS',
      },
      {
        path: 'freeze',
        loadComponent: () =>
          import('./semester-freeze/manager-freeze.component').then(
            (m) => m.ManagerFreezeComponent,
          ),
        title: 'Semester Freeze · NUST HMS',
      },
      {
        path: 'clearance',
        loadComponent: () =>
          import('./clearance/manager-clearance.component').then(
            (m) => m.ManagerClearanceComponent,
          ),
        title: 'Hostel Clearance · NUST HMS',
      },
      {
        path: 'announcements',
        loadComponent: () =>
          import('./announcements/manager-announcements.component').then(
            (m) => m.ManagerAnnouncementsComponent,
          ),
        title: 'Announcements · NUST HMS',
      },
      {
        path: 'reports',
        loadComponent: () =>
          import('./reports/manager-reports.component').then((m) => m.ManagerReportsComponent),
        title: 'Reports · NUST HMS',
      },
      {
        path: 'account',
        loadComponent: () =>
          import('../../shared/components/account-settings/account-settings.component').then(
            (m) => m.AccountSettingsComponent,
          ),
        data: { portal: 'manager' },
        title: 'Account settings · NUST HMS',
      },
    ],
  },
];
