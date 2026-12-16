import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { apiInterceptor } from '../interceptors/api.interceptor';
import { DevPreviewService } from './dev-preview.service';
import { ManagerPortalService } from './manager-portal.service';

@Component({ template: '' })
class DummyRouteComponent {}

describe('ManagerPortalService', () => {
  let service: ManagerPortalService;
  let httpMock: HttpTestingController;
  let devPreview: DevPreviewService;
  let auth: AuthService;

  beforeEach(() => {
    window.sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: DummyRouteComponent }]),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(ManagerPortalService);
    httpMock = TestBed.inject(HttpTestingController);
    devPreview = TestBed.inject(DevPreviewService);
    auth = TestBed.inject(AuthService);
    devPreview.clearPreview();
    auth.clearSession();
  });

  afterEach(() => {
    httpMock.verify();
    devPreview.clearPreview();
    auth.clearSession();
    window.sessionStorage.clear();
  });

  it('blocks Manager API calls cleanly in Development Preview with zero HTTP requests', async () => {
    devPreview.enterPreview('manager');

    const dashRes = await service.getDashboardOverview();
    const verifyRes = await service.manualVerifyAttendance({
      studentId: 's-1',
      date: '2026-12-13',
      reason: 'Verified in office',
      confirmedInPerson: true,
    });

    expect(dashRes.ok).toBe(false);
    expect(dashRes.isPreviewUnavailable).toBe(true);
    expect(verifyRes.ok).toBe(false);
    expect(verifyRes.isPreviewUnavailable).toBe(true);
    httpMock.expectNone(`${environment.apiBaseUrl}/dashboard/manager`);
    httpMock.expectNone(`${environment.apiBaseUrl}/attendance/manual`);
  });

  it('defensively strips confidential complaints from Manager complaint and activity responses', async () => {
    auth.setSessionUser({
      id: 'm-1',
      fullName: 'Hostel Manager',
      username: 'mgr_test',
      role: 'manager',
      portal: 'manager',
      assignedHostelId: 'H1',
      hostelName: 'Assigned Hostel',
    });

    const reqPromise = service.getRequests('complaint');
    const req = httpMock.expectOne(`${environment.apiBaseUrl}/complaints`);
    req.flush({
      success: true,
      message: 'OK',
      data: [
        {
          id: 'CMP-1',
          type: 'complaint',
          summary: 'Room fan issue',
          status: 'Submitted',
          isOpen: true,
          createdAt: '2026-12-13T10:00:00Z',
          updatedAt: '2026-12-13T10:00:00Z',
          latestUpdateText: 'Submitted',
          fields: [],
          timeline: [],
          student: { studentId: 's-1', fullName: 'Resident A', cmsId: '400001' },
          complaintMeta: { confidential: false },
        },
        {
          id: 'CMP-CONF',
          type: 'complaint',
          summary: 'About the Hostel Manager (confidential)',
          status: 'Submitted',
          isOpen: true,
          createdAt: '2026-12-13T10:05:00Z',
          updatedAt: '2026-12-13T10:05:00Z',
          latestUpdateText: 'Submitted',
          fields: [],
          timeline: [],
          student: { studentId: 's-2', fullName: 'Resident B', cmsId: '400002' },
          complaintMeta: { confidential: true },
        },
      ],
    });

    const reqRes = await reqPromise;
    expect(reqRes.ok).toBe(true);
    expect(reqRes.data?.length).toBe(1);
    expect(reqRes.data?.[0].id).toBe('CMP-1');

    const actRes = await service.getHostelActivity();
    expect(actRes.ok).toBe(true);
    expect(actRes.data).toEqual([]);
  });

  it('submits manual verification with mandatory reason and in-person flag without GPS fields', async () => {
    auth.setSessionUser({
      id: 'm-1',
      fullName: 'Hostel Manager',
      username: 'mgr_test',
      role: 'manager',
      portal: 'manager',
      assignedHostelId: 'H1',
    });

    const promise = service.manualVerifyAttendance({
      studentId: 's-1',
      date: '2026-12-13',
      reason: 'Verified in person at hostel office',
      confirmedInPerson: true,
    });

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/attendance/manual`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      studentId: 's-1',
      attendanceDate: '2026-12-13',
      status: 'PRESENT_MANUAL',
      reason: 'Verified in person at hostel office',
    });
    expect('latitude' in req.request.body).toBe(false);
    expect('longitude' in req.request.body).toBe(false);
    req.flush({ success: true, message: 'OK', data: null });

    const res = await promise;
    expect(res.ok).toBe(true);
  });
});
