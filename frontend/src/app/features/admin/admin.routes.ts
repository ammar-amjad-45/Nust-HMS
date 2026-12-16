import { Routes } from '@angular/router';
import { AdminLayoutComponent } from '../../layouts/admin-layout/admin-layout.component';

const loadSection = () =>
  import('../../shared/components/section-landing/section-landing.component').then(
    (m) => m.SectionLandingComponent,
  );

export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    component: AdminLayoutComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./dashboard/admin-dashboard.component').then((m) => m.AdminDashboardComponent),
        data: { portal: 'admin' },
        title: 'Dashboard · NUST HMS',
      },
      {
        path: 'section/:slug',
        loadComponent: loadSection,
        data: { portal: 'admin' },
        title: 'Section · NUST HMS',
      },
      {
        path: 'hostels',
        loadComponent: () =>
          import('./hostel-management/admin-hostels.component').then(
            (m) => m.AdminHostelsComponent,
          ),
        data: { portal: 'admin' },
        title: 'Hostel Management · NUST HMS',
      },
      {
        path: 'students',
        loadComponent: () =>
          import('./student-management/admin-students.component').then(
            (m) => m.AdminStudentsComponent,
          ),
        data: { portal: 'admin' },
        title: 'Student Management · NUST HMS',
      },
      {
        path: 'staff',
        loadComponent: () =>
          import('./staff-management/admin-staff.component').then((m) => m.AdminStaffComponent),
        data: { portal: 'admin' },
        title: 'Staff & User Management · NUST HMS',
      },
      {
        path: 'attendance',
        loadComponent: () =>
          import('./attendance-monitoring/admin-attendance.component').then(
            (m) => m.AdminAttendanceComponent,
          ),
        data: { portal: 'admin' },
        title: 'Attendance Monitoring · NUST HMS',
      },
      {
        path: 'allocations',
        loadComponent: () =>
          import('./allocation-monitoring/admin-allocations.component').then(
            (m) => m.AdminAllocationsComponent,
          ),
        data: { portal: 'admin' },
        title: 'Room & Allocation Monitoring · NUST HMS',
      },
      {
        path: 'leave',
        loadComponent: () =>
          import('./leave-monitoring/admin-leave.component').then((m) => m.AdminLeaveComponent),
        data: { portal: 'admin' },
        title: 'Leave & Out-pass Monitoring · NUST HMS',
      },
      {
        path: 'complaints',
        loadComponent: () =>
          import('./complaints-monitoring/admin-complaints.component').then(
            (m) => m.AdminComplaintsComponent,
          ),
        data: { portal: 'admin' },
        title: 'Complaints & Maintenance Monitoring · NUST HMS',
      },
      {
        path: 'freeze',
        loadComponent: () =>
          import('./semester-freeze/admin-freeze.component').then((m) => m.AdminFreezeComponent),
        data: { portal: 'admin' },
        title: 'Semester Freeze Decisions · NUST HMS',
      },
      {
        path: 'clearance',
        loadComponent: () =>
          import('./clearance-monitoring/admin-clearance.component').then(
            (m) => m.AdminClearanceComponent,
          ),
        data: { portal: 'admin' },
        title: 'Hostel Clearance Monitoring · NUST HMS',
      },
      {
        path: 'mess',
        loadComponent: () =>
          import('./mess-billing/admin-mess-billing.component').then(
            (m) => m.AdminMessBillingComponent,
          ),
        data: { portal: 'admin' },
        title: 'Mess & Billing Management · NUST HMS',
      },
      {
        path: 'reports',
        loadComponent: () =>
          import('./reports/admin-reports.component').then((m) => m.AdminReportsComponent),
        data: { portal: 'admin' },
        title: 'Reports & Analytics · NUST HMS',
      },
      {
        path: 'announcements',
        loadComponent: () =>
          import('./announcements/admin-announcements.component').then(
            (m) => m.AdminAnnouncementsComponent,
          ),
        data: { portal: 'admin' },
        title: 'Announcements Management · NUST HMS',
      },
      {
        path: 'config',
        loadComponent: () =>
          import('./system-configuration/admin-config.component').then(
            (m) => m.AdminConfigComponent,
          ),
        data: { portal: 'admin' },
        title: 'System Configuration · NUST HMS',
      },
      {
        path: 'audit',
        loadComponent: () =>
          import('./audit-logs/admin-audit.component').then((m) => m.AdminAuditComponent),
        data: { portal: 'admin' },
        title: 'Audit Logs · NUST HMS',
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./notifications/admin-notifications.component').then(
            (m) => m.AdminNotificationsComponent,
          ),
        data: { portal: 'admin', pageTitle: 'Notifications', icon: 'bell' },
        title: 'Notifications · NUST HMS',
      },
      {
        path: 'account',
        loadComponent: () =>
          import('../../shared/components/account-settings/account-settings.component').then(
            (m) => m.AccountSettingsComponent,
          ),
        data: { portal: 'admin', pageTitle: 'Account settings', icon: 'gear' },
        title: 'Account settings · NUST HMS',
      },
    ],
  },
];
