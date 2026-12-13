import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { AdminAuditLogEntry, AdminComplaintRow } from '../models/admin.models';
import { AdminPortalService } from './admin-portal.service';
import { DevPreviewService } from './dev-preview.service';

@Component({ template: '' })
class DummyRouteComponent {}

describe('AdminPortalService', () => {
  let service: AdminPortalService;
  let httpMock: HttpTestingController;
  let devPreview: DevPreviewService;
  let auth: AuthService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', component: DummyRouteComponent }]),
      ],
    });
    service = TestBed.inject(AdminPortalService);
    httpMock = TestBed.inject(HttpTestingController);
    devPreview = TestBed.inject(DevPreviewService);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => {
    devPreview.exitPreview();
    httpMock.verify();
  });

  it('blocks HTTP requests and returns preview-unavailable in Development Preview mode', async () => {
    devPreview.enterPreview('admin');

    const [dash, hostels, students, audit] = await Promise.all([
      service.getDashboardOverview(),
      service.getHostels(),
      service.getStudents(),
      service.getAuditLogs(),
    ]);

    expect(dash.ok).toBe(false);
    expect(dash.isPreviewUnavailable).toBe(true);
    expect(hostels.isPreviewUnavailable).toBe(true);
    expect(students.isPreviewUnavailable).toBe(true);
    expect(audit.isPreviewUnavailable).toBe(true);
  });

  it('blocks confidential complaints fetch when admin lacks confidential access permission', async () => {
    vi.spyOn(auth, 'hasConfidentialAccess').mockReturnValue(false);

    const res = await service.getComplaintsAndMaintenance('confidential');
    expect(res.ok).toBe(false);
    expect(res.isPreviewUnavailable).toBe(false);
    expect(res.error).toContain('restricted');
  });

  it('defensively strips confidential complaints from ordinary list when unauthorized', async () => {
    vi.spyOn(auth, 'hasConfidentialAccess').mockReturnValue(false);

    const promise = service.getComplaintsAndMaintenance('ordinary');
    const req = httpMock.expectOne((r) => r.url.includes('complaints'));
    const rows: AdminComplaintRow[] = [
      {
        id: 'CMP-001',
        type: 'complaint',
        student: { studentId: 's1', fullName: 'Student A', cmsId: '400001' },
        summary: 'Ordinary noise complaint',
        createdAt: '2026-10-01',
        updatedAt: '2026-10-01',
        latestUpdateText: 'Submitted',
        status: 'Open',
        isOpen: true,
        fields: [],
        timeline: [],
        hostelId: 'h1',
        hostelName: 'Hostel A',
        complaintMeta: { confidential: false },
      },
      {
        id: 'CMP-002',
        type: 'complaint',
        student: { studentId: 's2', fullName: 'Student B', cmsId: '400002' },
        summary: 'Confidential complaint against manager',
        createdAt: '2026-10-02',
        updatedAt: '2026-10-02',
        latestUpdateText: 'Submitted',
        status: 'Open',
        isOpen: true,
        fields: [],
        timeline: [],
        hostelId: 'h1',
        hostelName: 'Hostel A',
        complaintMeta: { confidential: true },
      },
    ];
    req.flush({ success: true, message: 'ok', data: rows });

    const res = await promise;
    expect(res.ok).toBe(true);
    expect(res.data?.length).toBe(1);
    expect(res.data?.[0].id).toBe('CMP-001');
  });

  it('defensively strips confidential audit entries when unauthorized', async () => {
    vi.spyOn(auth, 'hasConfidentialAccess').mockReturnValue(false);

    const promise = service.getAuditLogs();
    const req = httpMock.expectOne((r) => r.url.includes('audit-logs'));
    const entries: AdminAuditLogEntry[] = [
      {
        id: 'a1',
        timestamp: '2026-10-01T10:00:00Z',
        actorName: 'Admin One',
        actorRole: 'System Admin',
        action: 'Updated hostel geofence',
        recordRef: 'HST-01',
        result: 'Success',
      },
      {
        id: 'a2',
        timestamp: '2026-10-01T10:05:00Z',
        actorName: 'Admin Two',
        actorRole: 'System Admin',
        action: 'Viewed confidential complaint',
        recordRef: 'CONF-01',
        result: 'Success',
        confidential: true,
      },
    ];
    req.flush({ success: true, message: 'ok', data: entries });

    const res = await promise;
    expect(res.ok).toBe(true);
    expect(res.data?.length).toBe(1);
    expect(res.data?.[0].id).toBe('a1');
  });

  it('prevents an Admin from granting or modifying their own confidential complaint permission', async () => {
    vi.spyOn(auth, 'hasConfidentialAccess').mockReturnValue(true);
    vi.spyOn(auth, 'currentUser').mockReturnValue({
      id: 'admin-self',
      username: 'admin1',
      fullName: 'Admin One',
      role: 'admin',
      portal: 'admin',
      confidentialComplaintsAuthorized: true,
    });

    const res = await service.setConfidentialComplaintPermission('admin-self', false);
    expect(res.ok).toBe(false);
    expect(res.error).toContain('cannot grant or modify their own');
  });

  it('blocks confidential permission modification when caller lacks confidential access', async () => {
    vi.spyOn(auth, 'hasConfidentialAccess').mockReturnValue(false);

    const res = await service.setConfidentialComplaintPermission('other-admin', true);
    expect(res.ok).toBe(false);
    expect(res.error).toContain('appropriately authorized');
  });
});
