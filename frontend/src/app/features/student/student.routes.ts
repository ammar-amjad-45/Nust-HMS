import { Routes } from '@angular/router';
import { StudentLayoutComponent } from '../../layouts/student-layout/student-layout.component';

const loadSection = () =>
  import('../../shared/components/section-landing/section-landing.component').then(
    (m) => m.SectionLandingComponent,
  );

export const STUDENT_ROUTES: Routes = [
  {
    path: '',
    component: StudentLayoutComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./dashboard/student-dashboard.component').then(
            (m) => m.StudentDashboardComponent,
          ),
        title: 'Dashboard · NUST HMS',
      },
      {
        path: 'section/:slug',
        loadComponent: loadSection,
        data: { portal: 'student' },
        title: 'Section · NUST HMS',
      },
      {
        path: 'services',
        loadComponent: () =>
          import('./student-services-hub.component').then((m) => m.StudentServicesHubComponent),
        title: 'Requests & Services · NUST HMS',
      },
      {
        path: 'me',
        loadComponent: () =>
          import('./student-profile-hub.component').then((m) => m.StudentProfileHubComponent),
        title: 'Profile · NUST HMS',
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./profile/student-profile.component').then((m) => m.StudentProfileComponent),
        title: 'My Profile · NUST HMS',
      },
      {
        path: 'room',
        loadComponent: () =>
          import('./room/student-room.component').then((m) => m.StudentRoomComponent),
        title: 'My Room · NUST HMS',
      },
      {
        path: 'attendance',
        loadComponent: () =>
          import('./attendance/student-attendance.component').then(
            (m) => m.StudentAttendanceComponent,
          ),
        title: 'Attendance · NUST HMS',
      },
      {
        path: 'leave',
        loadComponent: () =>
          import('./leave/student-leave.component').then((m) => m.StudentLeaveComponent),
        title: 'Leave & Out-pass · NUST HMS',
      },
      {
        path: 'mess',
        loadComponent: () =>
          import('./mess-billing/student-mess-billing.component').then(
            (m) => m.StudentMessBillingComponent,
          ),
        title: 'Mess & Billing · NUST HMS',
      },
      {
        path: 'menu',
        loadComponent: () =>
          import('./mess-menu/student-mess-menu.component').then(
            (m) => m.StudentMessMenuComponent,
          ),
        title: 'Mess Menu · NUST HMS',
      },
      {
        path: 'maintenance',
        loadComponent: () =>
          import('./maintenance/student-maintenance.component').then(
            (m) => m.StudentMaintenanceComponent,
          ),
        title: 'Maintenance · NUST HMS',
      },
      {
        path: 'visitors',
        loadComponent: () =>
          import('./visitors/student-visitors.component').then((m) => m.StudentVisitorsComponent),
        title: 'Visitors · NUST HMS',
      },
      {
        path: 'vehicles',
        loadComponent: () =>
          import('./vehicles/student-vehicles.component').then((m) => m.StudentVehiclesComponent),
        title: 'Vehicles · NUST HMS',
      },
      {
        path: 'complaints',
        loadComponent: () =>
          import('./complaints/student-complaints.component').then(
            (m) => m.StudentComplaintsComponent,
          ),
        title: 'Complaints & Feedback · NUST HMS',
      },
      {
        path: 'freeze',
        loadComponent: () =>
          import('./semester-freeze/student-freeze.component').then(
            (m) => m.StudentFreezeComponent,
          ),
        title: 'Semester Freeze · NUST HMS',
      },
      {
        path: 'clearance',
        loadComponent: () =>
          import('./clearance/student-clearance.component').then(
            (m) => m.StudentClearanceComponent,
          ),
        title: 'Hostel Clearance · NUST HMS',
      },
      {
        path: 'requests',
        loadComponent: () =>
          import('./requests/student-requests.component').then((m) => m.StudentRequestsComponent),
        title: 'My Requests · NUST HMS',
      },
      {
        path: 'alerts',
        loadComponent: () =>
          import('./alerts/student-alerts.component').then((m) => m.StudentAlertsComponent),
        title: 'Announcements & Notifications · NUST HMS',
      },
      {
        path: 'account',
        loadComponent: () =>
          import('../../shared/components/account-settings/account-settings.component').then(
            (m) => m.AccountSettingsComponent,
          ),
        data: { portal: 'student' },
        title: 'Account settings · NUST HMS',
      },
    ],
  },
];
