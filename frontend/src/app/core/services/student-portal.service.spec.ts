import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { apiInterceptor } from '../interceptors/api.interceptor';
import { DevPreviewService } from './dev-preview.service';
import { StudentPortalService } from './student-portal.service';

describe('StudentPortalService', () => {
  let service: StudentPortalService;
  let httpMock: HttpTestingController;
  let devPreview: DevPreviewService;
  let auth: AuthService;

  beforeEach(() => {
    window.sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(StudentPortalService);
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

  it('blocks API calls cleanly in Development Preview mode with zero HTTP requests', async () => {
    devPreview.enterPreview('student');

    const profileRes = await service.getMyProfile();
    const payRes = await service.submitPaymentReference({
      invoiceId: 'INV-1',
      channel: '1BILL',
      transactionReference: 'REF-1',
      paidOn: '2026-12-13',
      amountPkr: 15000,
    });

    expect(profileRes.ok).toBe(false);
    expect(profileRes.isPreviewUnavailable).toBe(true);
    expect(payRes.ok).toBe(false);
    expect(payRes.isPreviewUnavailable).toBe(true);
    httpMock.expectNone(`${environment.apiBaseUrl}/students/me`);
    httpMock.expectNone(`${environment.apiBaseUrl}/mess/invoices/INV-1/mark-pending-verification`);
  });

  it('calls Contract 01 GET /api/v1/students/me when authenticated', async () => {
    auth.setSessionUser({
      id: 'u-1',
      fullName: 'Test Student',
      username: '400001',
      role: 'student',
      portal: 'student',
      studentId: 's-1',
    });

    const promise = service.getMyProfile();
    const req = httpMock.expectOne(`${environment.apiBaseUrl}/students/me`);
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush({
      success: true,
      message: 'OK',
      data: {
        id: 's-1',
        cmsId: '400001',
        fullName: 'Test Student',
        residencyStatus: 'Active',
      },
    });

    const res = await promise;
    expect(res.ok).toBe(true);
    expect(res.data?.cmsId).toBe('400001');
  });

  it('handles markAnnouncementRead without hitting /notifications/:id/read', async () => {
    auth.setSessionUser({
      id: 'u-1',
      fullName: 'Test Student',
      username: '400001',
      role: 'student',
      portal: 'student',
      studentId: 's-1',
    });

    const res = await service.markAnnouncementRead('ann-123');
    expect(res.ok).toBe(true);
    httpMock.expectNone(`${environment.apiBaseUrl}/notifications/ann-123/read`);
  });

  it('rejects cmsId edits locally and wires Contract 09 profile correction submission & history', async () => {
    auth.setSessionUser({
      id: 'u-1',
      fullName: 'Test Student',
      username: '400001',
      role: 'student',
      portal: 'student',
      studentId: 's-1',
    });

    const cmsBlocked = await service.submitProfileCorrection({
      fieldKey: 'cmsId',
      fieldLabel: 'CMS ID',
      correctionCategory: 'sensitive',
      assignedReviewer: 'System Admin',
      currentValue: '400001',
      requestedValue: '999999',
      reason: 'Cannot change',
      attachments: [],
    });
    expect(cmsBlocked.ok).toBe(false);
    httpMock.expectNone(`${environment.apiBaseUrl}/profile-corrections`);

    const submitPromise = service.submitProfileCorrection({
      fieldKey: 'phone',
      fieldLabel: 'Phone number',
      correctionCategory: 'ordinary',
      assignedReviewer: 'Hostel Manager',
      currentValue: '+92-300-0000001',
      requestedValue: '+92-300-7778899',
      reason: 'Updated personal mobile number',
      attachments: [],
    });

    const postReq = httpMock.expectOne(`${environment.apiBaseUrl}/profile-corrections`);
    expect(postReq.request.method).toBe('POST');
    expect(postReq.request.body).toEqual({
      fieldKey: 'phone',
      requestedValue: '+92-300-7778899',
      reason: 'Updated personal mobile number',
      attachmentUrls: [],
    });
    postReq.flush({
      success: true,
      message: 'Created',
      data: {
        id: 'pc-1',
        referenceCode: 'PC-2026-0001',
        fieldKey: 'phone',
        fieldLabel: 'Phone number',
        fieldCategory: 'ORDINARY',
        currentValue: '+92-300-0000001',
        requestedValue: '+92-300-7778899',
        reason: 'Updated personal mobile number',
        status: 'PENDING',
        createdAt: '2026-12-17T00:00:00Z',
        updatedAt: '2026-12-17T00:00:00Z',
      },
    });
    const submitRes = await submitPromise;
    expect(submitRes.ok).toBe(true);
    expect(submitRes.data?.type).toBe('correction');
    expect(submitRes.data?.correctionMeta?.assignedReviewer).toBe('Hostel Manager');

    const listPromise = service.getMyRequests('correction');
    const getReq = httpMock.expectOne(`${environment.apiBaseUrl}/profile-corrections/me`);
    expect(getReq.request.method).toBe('GET');
    getReq.flush({ success: true, message: 'OK', data: [] });
    const listRes = await listPromise;
    expect(listRes.ok).toBe(true);
  });
});
