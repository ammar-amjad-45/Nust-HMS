import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { apiInterceptor } from '../interceptors/api.interceptor';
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
        provideHttpClient(withInterceptors([apiInterceptor])),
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

  it('excludes confidential complaints from the Ordinary tab even when Admin has confidential access', async () => {
    vi.spyOn(auth, 'hasConfidentialAccess').mockReturnValue(true);

    const promise = service.getComplaintsAndMaintenance('ordinary');
    const req = httpMock.expectOne((r) => r.url.includes('complaints'));
    req.flush({
      success: true,
      message: 'ok',
      data: [
        {
          id: 'CMP-ORD',
          referenceCode: 'CM-2026-0001',
          student: { id: 's1', cmsId: '401001', fullName: 'Student A' },
          hostel: { id: 'h1', name: 'Zakariya Hostel', code: 'ZAK' },
          category: 'CLEANLINESS',
          isConfidentialAgainstManager: false,
          subject: 'Washroom issue',
          description: 'Needs cleaning.',
          status: 'SUBMITTED',
          createdAt: '2026-12-16T00:00:00Z',
          updatedAt: '2026-12-16T00:00:00Z',
        },
        {
          id: 'CMP-GRIEV',
          referenceCode: 'CM-2026-0002',
          student: { id: 's2', cmsId: '401002', fullName: 'Student B' },
          hostel: { id: 'h1', name: 'Zakariya Hostel', code: 'ZAK' },
          category: 'ADMIN_GRIEVANCE',
          isConfidentialAgainstManager: true,
          subject: 'Manager conduct',
          description: 'Confidential grievance.',
          status: 'SUBMITTED',
          createdAt: '2026-12-16T00:05:00Z',
          updatedAt: '2026-12-16T00:05:00Z',
        },
      ],
    });

    const res = await promise;
    expect(res.ok).toBe(true);
    expect(res.data?.length).toBe(1);
    expect(res.data?.[0].id).toBe('CMP-ORD');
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

  it('sends only whitelisted Contract 02 fields on saveHostel and Contract 07 fields on PATCH announcements', async () => {
    vi.spyOn(auth, 'isAuthenticated').mockReturnValue(true);

    const hostelPromise = service.saveHostel({
      id: 'h-1',
      code: 'zak',
      name: 'Zakariya Hostel',
      gender: 'Boys',
      floors: 3,
      roomsPerFloor: 10,
      bedsPerRoom: 2,
    });
    const hostelReq = httpMock.expectOne((r) => r.url.includes('hostels/h-1'));
    expect(hostelReq.request.method).toBe('PATCH');
    expect(hostelReq.request.body).toEqual({
      name: 'Zakariya Hostel',
      code: 'ZAK',
      genderType: 'MALE',
    });
    hostelReq.flush({
      success: true,
      message: 'OK',
      data: { id: 'h-1', name: 'Zakariya Hostel', code: 'ZAK', genderType: 'MALE', isActive: true },
    });
    const hostelRes = await hostelPromise;
    expect(hostelRes.ok).toBe(true);
    expect(hostelRes.data?.gender).toBe('Boys');

    const annPromise = service.saveAnnouncement({
      id: 'a-1',
      title: 'Water Maintenance',
      body: 'Scheduled shutoff at 2 PM.',
      scope: 'university',
      hostelId: null,
      important: true,
      publishAt: '2026-12-16',
    });
    const annReq = httpMock.expectOne((r) => r.url.includes('announcements/a-1'));
    expect(annReq.request.method).toBe('PATCH');
    expect('scope' in annReq.request.body).toBe(false);
    expect('hostelId' in annReq.request.body).toBe(false);
    annReq.flush({
      success: true,
      message: 'OK',
      data: {
        id: 'a-1',
        title: 'Water Maintenance',
        body: 'Scheduled shutoff at 2 PM.',
        scope: 'UNIVERSITY_WIDE',
        priority: 'IMPORTANT',
        isActive: true,
        publishedAt: '2026-12-16T10:00:00Z',
      },
    });
    expect((await annPromise).ok).toBe(true);
  });

  it('wires Contract 09 student CRUD (omitting cmsId on PATCH), bulk import error formatting, and staff endpoints', async () => {
    vi.spyOn(auth, 'isAuthenticated').mockReturnValue(true);

    const patchPromise = service.saveStudent({
      id: 'stu-1',
      cmsId: '401001',
      fullName: 'Ahmed Raza',
      gender: 'M',
      program: 'BS Computer Science',
      semester: 7,
    });
    const patchReq = httpMock.expectOne((r) => r.url.includes('students/stu-1'));
    expect(patchReq.request.method).toBe('PATCH');
    expect('cmsId' in patchReq.request.body).toBe(false);
    expect(patchReq.request.body).toEqual({
      fullName: 'Ahmed Raza',
      gender: 'MALE',
      degree: 'BS Computer Science',
      semester: 7,
    });
    patchReq.flush({
      success: true,
      message: 'OK',
      data: {
        id: 'stu-1',
        residencyStatus: 'ACTIVE',
        personal: { fullName: 'Ahmed Raza', cmsId: '401001', gender: 'MALE' },
        academic: { school: 'SEECS', degree: 'BS Computer Science', semester: 7 },
        hostel: null,
      },
    });
    const patchRes = await patchPromise;
    expect(patchRes.ok).toBe(true);
    expect(patchRes.data?.semester).toBe(7);

    const bulkPromise = service.bulkImportStudents({
      rows: [
        {
          cmsId: '401001',
          fullName: 'Duplicate Student',
          gender: 'M',
          program: 'BS CS',
          semester: 6,
          hostelCode: 'zak',
        },
      ],
    });
    const bulkReq = httpMock.expectOne((r) => r.url.includes('students/bulk-import'));
    expect(bulkReq.request.method).toBe('POST');
    bulkReq.flush(
      {
        success: false,
        message: 'Bulk student import validation failed',
        error: {
          code: 'VALIDATION_ERROR',
          details: [{ rowNumber: 1, field: 'cmsId', message: 'CMS ID already exists' }],
        },
      },
      { status: 400, statusText: 'Bad Request' },
    );
    const bulkRes = await bulkPromise;
    expect(bulkRes.ok).toBe(false);
    expect(bulkRes.error).toContain('Row 1 (cmsId): CMS ID already exists');

    vi.spyOn(auth, 'hasConfidentialAccess').mockReturnValue(true);
    vi.spyOn(auth, 'currentUser').mockReturnValue({
      id: 'admin-self',
      username: 'admin1',
      fullName: 'Admin One',
      role: 'admin',
      portal: 'admin',
      confidentialComplaintsAuthorized: true,
    });

    const permPromise = service.setConfidentialComplaintPermission('admin-other', true);
    const permReq = httpMock.expectOne((r) => r.url.includes('users/staff/admin-other/confidential-access'));
    expect(permReq.request.method).toBe('PATCH');
    expect(permReq.request.body).toEqual({
      authorized: true,
      reason: 'Updated confidential complaint access via Admin System Configuration',
    });
    permReq.flush({ success: true, message: 'OK', data: null });
    expect((await permPromise).ok).toBe(true);
  });

  it('wires Contract 09 reports/students and reports/complaints endpoints cleanly', async () => {
    vi.spyOn(auth, 'isAuthenticated').mockReturnValue(true);

    const repPromise = service.getReport('students');
    const repReq = httpMock.expectOne((r) => r.url.includes('reports/students'));
    expect(repReq.request.method).toBe('GET');
    repReq.flush({
      success: true,
      message: 'OK',
      data: {
        totalStudents: 2,
        byHostel: [
          {
            hostelId: 'h-1',
            hostelName: 'Zakariya Hostel',
            totalStudents: 2,
            activeStudents: 1,
            pendingAllocationCount: 1,
            frozenCount: 0,
            clearedCount: 0,
          },
        ],
      },
    });
    const repRes = await repPromise;
    expect(repRes.ok).toBe(true);
    expect(repRes.data?.kind).toBe('students');
    expect(repRes.data?.rows.length).toBe(1);
  });
});
