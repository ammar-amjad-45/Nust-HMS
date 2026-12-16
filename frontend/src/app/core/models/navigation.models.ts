import { IconName } from '../../shared/components/app-icon/icon-paths';
import { BreadcrumbItem } from '../../shared/components/page-header/page-header.component';
import { PortalType, UserRole } from './api.models';

export interface PortalNavItem {
  readonly key: string;
  readonly label: string;
  readonly route: string;
  readonly icon: IconName;
  readonly description?: string;
  readonly mobileLabel?: string;
  readonly badgeKey?: 'pendingAllocations';
}

export interface PortalNavGroup {
  readonly slug: string;
  readonly group: string;
  readonly sectionRoute: string;
  readonly onlyBadge?: string;
  readonly items: readonly PortalNavItem[];
}

export interface StudentBottomNavItem {
  readonly key: string;
  readonly label: string;
  readonly route: string;
  readonly icon: IconName;
  readonly ownsPrefixes: readonly string[];
  readonly showUnreadCount?: boolean;
}

export const ROLE_LABEL: Readonly<Record<UserRole, string>> = {
  student: 'Student',
  manager: 'Hostel Manager',
  caretaker: 'Caretaker',
  admin: 'System Admin',
};

export const PORTAL_LABEL: Readonly<Record<PortalType, string>> = {
  student: 'Student',
  manager: 'Manager',
  admin: 'Admin',
};

export const NOTIFICATIONS_ROUTE: Readonly<Record<PortalType, string>> = {
  student: '/student/alerts',
  manager: '/manager/activity',
  admin: '/admin/notifications',
};

/**
 * Approved navigation hierarchies for all three portals.
 * Every non-Overview group has a real clickable section overview route so
 * every breadcrumb parent navigates to a real page.
 */
export const PORTAL_NAV: Readonly<Record<PortalType, readonly PortalNavGroup[]>> = {
  student: [
    {
      slug: 'overview',
      group: 'Overview',
      sectionRoute: '/student/dashboard',
      items: [
        {
          key: 'student-dashboard',
          label: 'Dashboard',
          route: '/student/dashboard',
          icon: 'home',
          description: 'Hostel overview, attendance, mess summary, and alerts',
        },
      ],
    },
    {
      slug: 'my-hostel',
      group: 'My Hostel',
      sectionRoute: '/student/section/my-hostel',
      items: [
        {
          key: 'student-profile',
          label: 'My Profile',
          route: '/student/profile',
          icon: 'idcard',
          description: 'Personal, academic, contact, and guardian details',
        },
        {
          key: 'student-room',
          label: 'My Room',
          route: '/student/room',
          icon: 'bed',
          description: 'Hostel, floor, room, bed, roommates, and allocation history',
        },
        {
          key: 'student-attendance',
          label: 'Attendance',
          route: '/student/attendance',
          icon: 'calcheck',
          description: 'Nightly GPS attendance, calendar, and recent records',
        },
      ],
    },
    {
      slug: 'requests-and-services',
      group: 'Requests & Services',
      sectionRoute: '/student/services',
      items: [
        {
          key: 'student-leave',
          label: 'Leave & Out-pass',
          route: '/student/leave',
          icon: 'door',
          description: 'Apply for leave, extend, cancel, or report early return',
        },
        {
          key: 'student-mess',
          label: 'Mess & Billing',
          route: '/student/mess',
          icon: 'receipt',
          description: 'Invoices, mess-off deductions, 1BILL reference, and history',
        },
        {
          key: 'student-menu',
          label: 'Mess Menu',
          route: '/student/menu',
          icon: 'calendar',
          description: 'Weekly menu, meal timings, and meal feedback',
        },
        {
          key: 'student-maintenance',
          label: 'Maintenance',
          route: '/student/maintenance',
          icon: 'wrench',
          description: 'Report a problem in your room or hostel',
        },
        {
          key: 'student-visitors',
          label: 'Visitors',
          route: '/student/visitors',
          icon: 'visitor',
          description: 'Request campus entry for a visitor',
        },
        {
          key: 'student-vehicles',
          label: 'Vehicles',
          route: '/student/vehicles',
          icon: 'car',
          description: 'Register a vehicle and track approval',
        },
        {
          key: 'student-complaints',
          label: 'Complaints & Feedback',
          route: '/student/complaints',
          icon: 'message',
          description: 'Raise a hostel or confidential complaint',
        },
        {
          key: 'student-freeze',
          label: 'Semester Freeze',
          route: '/student/freeze',
          icon: 'snow',
          description: 'Apply to freeze your semester and track DD Hostels decision',
        },
        {
          key: 'student-clearance',
          label: 'Hostel Clearance',
          route: '/student/clearance',
          icon: 'clipcheck',
          description: 'Start hostel clearance and track departmental checks',
        },
        {
          key: 'student-requests',
          label: 'My Requests',
          route: '/student/requests',
          icon: 'list',
          description: 'Track every request in one place',
        },
      ],
    },
    {
      slug: 'communication',
      group: 'Communication',
      sectionRoute: '/student/section/communication',
      items: [
        {
          key: 'student-alerts',
          label: 'Announcements & Notifications',
          mobileLabel: 'Alerts',
          route: '/student/alerts',
          icon: 'bell',
          description: 'Important announcements and in-app notifications',
        },
      ],
    },
  ],
  manager: [
    {
      slug: 'overview',
      group: 'Overview',
      sectionRoute: '/manager/dashboard',
      items: [
        {
          key: 'manager-dashboard',
          label: 'Dashboard',
          route: '/manager/dashboard',
          icon: 'home',
          description: 'Assigned hostel summary, live attendance, and action queues',
        },
        {
          key: 'manager-activity',
          label: 'Notifications / Activity',
          route: '/manager/activity',
          icon: 'activity',
          description: 'Notifications and assigned hostel activity feed',
        },
      ],
    },
    {
      slug: 'residents-and-rooms',
      group: 'Residents & Rooms',
      sectionRoute: '/manager/section/residents-and-rooms',
      items: [
        {
          key: 'manager-students',
          label: 'Student Management',
          route: '/manager/students',
          icon: 'users',
          description: 'Hostel residents and profile correction requests',
        },
        {
          key: 'manager-rooms',
          label: 'Hostel & Room Management',
          route: '/manager/rooms',
          icon: 'building',
          description: 'Floors, rooms, beds, and current occupancy',
        },
        {
          key: 'manager-allocations',
          label: 'Pending Hostel Allocations',
          route: '/manager/allocations',
          icon: 'bed',
          badgeKey: 'pendingAllocations',
          description: 'Allocate rooms and beds to assigned students',
        },
      ],
    },
    {
      slug: 'daily-operations',
      group: 'Daily Operations',
      sectionRoute: '/manager/section/daily-operations',
      items: [
        {
          key: 'manager-attendance',
          label: 'Attendance Management',
          route: '/manager/attendance',
          icon: 'calcheck',
          description: 'Daily attendance, GPS exceptions, and manual verification',
        },
        {
          key: 'manager-leave',
          label: 'Leave & Out-pass Management',
          route: '/manager/leave',
          icon: 'door',
          description: 'Approve leave, extensions, cancellations, and actual returns',
        },
        {
          key: 'manager-visitors',
          label: 'Visitor Requests',
          route: '/manager/visitors',
          icon: 'visitor',
          description: 'Review and decide visitor entry requests',
        },
        {
          key: 'manager-vehicles',
          label: 'Vehicle Management',
          route: '/manager/vehicles',
          icon: 'car',
          description: 'Approve vehicle registrations and view records',
        },
      ],
    },
    {
      slug: 'services',
      group: 'Services',
      sectionRoute: '/manager/section/services',
      items: [
        {
          key: 'manager-mess',
          label: 'Mess & Billing Operations',
          route: '/manager/mess',
          icon: 'receipt',
          description: 'Mess-off eligibility, invoice status, and outstanding dues',
        },
        {
          key: 'manager-complaints',
          label: 'Complaints Management',
          route: '/manager/complaints',
          icon: 'message',
          description: 'Manage ordinary hostel complaints',
        },
        {
          key: 'manager-maintenance',
          label: 'Maintenance Management',
          route: '/manager/maintenance',
          icon: 'wrench',
          description: 'Assign work and track maintenance resolution',
        },
        {
          key: 'manager-freeze',
          label: 'Semester Freeze',
          route: '/manager/freeze',
          icon: 'snow',
          description: 'Review and forward applications to DD Hostels',
        },
        {
          key: 'manager-clearance',
          label: 'Hostel Clearance',
          route: '/manager/clearance',
          icon: 'clipcheck',
          description: 'Room/key/vacating checks and final clearance',
        },
      ],
    },
    {
      slug: 'communication-and-reports',
      group: 'Communication & Reports',
      sectionRoute: '/manager/section/communication-and-reports',
      items: [
        {
          key: 'manager-announcements',
          label: 'Announcements',
          route: '/manager/announcements',
          icon: 'megaphone',
          description: 'Manage hostel-specific announcements',
        },
        {
          key: 'manager-reports',
          label: 'Reports',
          route: '/manager/reports',
          icon: 'chart',
          description: 'Hostel operational reports and exports',
        },
      ],
    },
  ],
  admin: [
    {
      slug: 'overview',
      group: 'Overview',
      sectionRoute: '/admin/dashboard',
      items: [
        {
          key: 'admin-dashboard',
          label: 'Dashboard',
          route: '/admin/dashboard',
          icon: 'home',
          description: 'University-wide occupancy, attendance, billing, and alerts',
        },
      ],
    },
    {
      slug: 'administration',
      group: 'Administration',
      sectionRoute: '/admin/section/administration',
      items: [
        {
          key: 'admin-hostels',
          label: 'Hostel Management',
          route: '/admin/hostels',
          icon: 'building',
          description: 'Create hostels, manage room structure, and geofences',
        },
        {
          key: 'admin-students',
          label: 'Student Management',
          route: '/admin/students',
          icon: 'users',
          description: 'Manage students, bulk import, and hostel assignments/transfers',
        },
        {
          key: 'admin-staff',
          label: 'Staff & User Management',
          route: '/admin/staff',
          icon: 'usercog',
          description: 'Create staff accounts, assign hostels, and manage status',
        },
      ],
    },
    {
      slug: 'monitoring',
      group: 'Monitoring',
      sectionRoute: '/admin/section/monitoring',
      items: [
        {
          key: 'admin-attendance',
          label: 'Attendance Monitoring',
          route: '/admin/attendance',
          icon: 'calcheck',
          description: 'University-wide read-only attendance oversight',
        },
        {
          key: 'admin-allocations',
          label: 'Room & Allocation Monitoring',
          route: '/admin/allocations',
          icon: 'bed',
          description: 'Current allocations, pending beds, and transfer history',
        },
        {
          key: 'admin-leave',
          label: 'Leave & Out-pass Monitoring',
          route: '/admin/leave',
          icon: 'door',
          description: 'Read-only leave, overdue return, and mess-off tracking',
        },
        {
          key: 'admin-complaints',
          label: 'Complaints & Maintenance Monitoring',
          route: '/admin/complaints',
          icon: 'message',
          description: 'Complaints, maintenance, and authorized confidential queue',
        },
        {
          key: 'admin-freeze',
          label: 'Semester Freeze Decisions',
          route: '/admin/freeze',
          icon: 'snow',
          description: 'Record DD Hostels decisions on forwarded applications',
        },
        {
          key: 'admin-clearance',
          label: 'Hostel Clearance Monitoring',
          route: '/admin/clearance',
          icon: 'clipcheck',
          description: 'Monitor clearance cases and departmental checks',
        },
      ],
    },
    {
      slug: 'finance',
      group: 'Finance',
      sectionRoute: '/admin/section/finance',
      items: [
        {
          key: 'admin-mess',
          label: 'Mess & Billing Management',
          route: '/admin/mess',
          icon: 'receipt',
          description: 'Invoice monitoring, payment verification records, and rates',
        },
      ],
    },
    {
      slug: 'insights-and-communication',
      group: 'Insights & Communication',
      sectionRoute: '/admin/section/insights-and-communication',
      items: [
        {
          key: 'admin-reports',
          label: 'Reports & Analytics',
          route: '/admin/reports',
          icon: 'chart',
          description: 'University-wide operational and financial analytics',
        },
        {
          key: 'admin-announcements',
          label: 'Announcements Management',
          route: '/admin/announcements',
          icon: 'megaphone',
          description: 'University-wide and hostel-scoped announcements',
        },
      ],
    },
    {
      slug: 'system',
      group: 'System',
      sectionRoute: '/admin/section/system',
      onlyBadge: 'Admin only',
      items: [
        {
          key: 'admin-config',
          label: 'System Configuration',
          route: '/admin/config',
          icon: 'sliders',
          description: 'Attendance rules, billing config, sessions, and permissions',
        },
        {
          key: 'admin-audit',
          label: 'Audit Logs',
          route: '/admin/audit',
          icon: 'history',
          description: 'Read-only, append-only administrative audit trail',
        },
      ],
    },
  ],
};

/**
 * Approved five-item Student mobile bottom navigation (< 768px).
 */
export const STUDENT_BOTTOM_NAV: readonly StudentBottomNavItem[] = [
  {
    key: 'home',
    label: 'Home',
    route: '/student/dashboard',
    icon: 'home',
    ownsPrefixes: ['/student/dashboard'],
  },
  {
    key: 'attendance',
    label: 'Attendance',
    route: '/student/attendance',
    icon: 'calcheck',
    ownsPrefixes: ['/student/attendance'],
  },
  {
    key: 'requests',
    label: 'Requests',
    route: '/student/services',
    icon: 'grid',
    ownsPrefixes: [
      '/student/services',
      '/student/leave',
      '/student/mess',
      '/student/menu',
      '/student/maintenance',
      '/student/visitors',
      '/student/vehicles',
      '/student/complaints',
      '/student/freeze',
      '/student/clearance',
      '/student/requests',
    ],
  },
  {
    key: 'alerts',
    label: 'Alerts',
    route: '/student/alerts',
    icon: 'bell',
    ownsPrefixes: ['/student/alerts', '/student/section/communication'],
    showUnreadCount: true,
  },
  {
    key: 'profile',
    label: 'Profile',
    route: '/student/me',
    icon: 'user',
    ownsPrefixes: [
      '/student/me',
      '/student/profile',
      '/student/room',
      '/student/account',
      '/student/section/my-hostel',
    ],
  },
];

export function findNavGroup(portal: PortalType, slug: string): PortalNavGroup | null {
  return PORTAL_NAV[portal].find((g) => g.slug === slug) ?? null;
}

export function findNavItemByRoute(
  portal: PortalType,
  route: string,
): { group: PortalNavGroup; item: PortalNavItem } | null {
  for (const group of PORTAL_NAV[portal]) {
    const item = group.items.find((i) => i.route === route);
    if (item) {
      return { group, item };
    }
  }
  return null;
}

/**
 * Builds standard clickable breadcrumbs: Portal > Section > Page.
 * Every parent breadcrumb links to a real route.
 */
export function breadcrumbsForModule(portal: PortalType, route: string): readonly BreadcrumbItem[] {
  const homeRoute = `/${portal}/dashboard`;
  if (route === homeRoute) {
    return [{ label: 'Dashboard' }];
  }

  const found = findNavItemByRoute(portal, route);
  const crumbs: BreadcrumbItem[] = [{ label: PORTAL_LABEL[portal], route: homeRoute }];

  if (found) {
    if (found.group.slug !== 'overview') {
      crumbs.push({ label: found.group.group, route: found.group.sectionRoute });
    }
    crumbs.push({ label: found.item.label });
    return crumbs;
  }

  return crumbs;
}
