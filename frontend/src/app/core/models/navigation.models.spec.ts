import {
  PORTAL_NAV,
  STUDENT_BOTTOM_NAV,
  breadcrumbsForModule,
  findNavGroup,
} from './navigation.models';

describe('Navigation Hierarchy & Breadcrumbs', () => {
  it('provides clickable parent breadcrumbs for all three portals', () => {
    const managerCrumbs = breadcrumbsForModule('manager', '/manager/complaints');
    expect(managerCrumbs).toEqual([
      { label: 'Manager', route: '/manager/dashboard' },
      { label: 'Services', route: '/manager/section/services' },
      { label: 'Complaints Management' },
    ]);

    const studentCrumbs = breadcrumbsForModule('student', '/student/mess');
    expect(studentCrumbs).toEqual([
      { label: 'Student', route: '/student/dashboard' },
      { label: 'Requests & Services', route: '/student/services' },
      { label: 'Mess & Billing' },
    ]);

    const adminCrumbs = breadcrumbsForModule('admin', '/admin/audit');
    expect(adminCrumbs).toEqual([
      { label: 'Admin', route: '/admin/dashboard' },
      { label: 'System', route: '/admin/section/system' },
      { label: 'Audit Logs' },
    ]);
  });

  it('defines exact approved module counts and five-item student mobile bottom nav', () => {
    const studentCount = PORTAL_NAV.student.reduce((acc, g) => acc + g.items.length, 0);
    const managerCount = PORTAL_NAV.manager.reduce((acc, g) => acc + g.items.length, 0);
    const adminCount = PORTAL_NAV.admin.reduce((acc, g) => acc + g.items.length, 0);

    expect(studentCount).toBe(15);
    expect(managerCount).toBe(16);
    expect(adminCount).toBe(15);

    expect(STUDENT_BOTTOM_NAV.map((b) => b.label)).toEqual([
      'Home',
      'Attendance',
      'Requests',
      'Alerts',
      'Profile',
    ]);
    expect(findNavGroup('admin', 'system')?.onlyBadge).toBe('Admin only');
  });
});
