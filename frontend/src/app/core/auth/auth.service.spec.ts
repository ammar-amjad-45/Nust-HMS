import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { authGuard, guestOnlyGuard } from '../guards/auth.guard';
import { confidentialComplaintsGuard, portalGuard } from '../guards/role.guard';
import { apiInterceptor } from '../interceptors/api.interceptor';
import { authInterceptor } from '../interceptors/auth.interceptor';
import { ApiErrorResponse } from '../models/api.models';
import { ApiClientService } from '../services/api-client.service';
import { DevPreviewService } from '../services/dev-preview.service';
import { AuthService } from './auth.service';

describe('AuthService, Contract 01 Alignment, Interceptors & Route Guards', () => {
  let auth: AuthService;
  let api: ApiClientService;
  let devPreview: DevPreviewService;
  let httpMock: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    window.sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'student/dashboard', children: [] },
          { path: 'manager/dashboard', children: [] },
          { path: 'admin/dashboard', children: [] },
          { path: 'login', children: [] },
        ]),
        provideHttpClient(withInterceptors([authInterceptor, apiInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    auth = TestBed.inject(AuthService);
    api = TestBed.inject(ApiClientService);
    devPreview = TestBed.inject(DevPreviewService);
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    devPreview.clearPreview();
    window.sessionStorage.clear();
    httpMock.verify();
  });

  it('authenticates via /api/v1/auth/login with Contract 01 user fields and resolves portal', async () => {
    const loginPromise = firstValueFrom(auth.login('test-user', 'secret'));

    const req = httpMock.expectOne(`${environment.apiBaseUrl}/auth/login`);
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBe(true);
    req.flush({
      success: true,
      message: 'Operation successful',
      data: {
        user: {
          id: 'u-1',
          username: 'test-user',
          fullName: 'Manager User',
          role: 'caretaker',
          portal: 'manager',
          assignedHostelId: 'h-1',
          staffTitle: 'Caretaker',
        },
        accessToken: 'token-abc',
      },
    });

    const result = await loginPromise;
    expect(result.ok).toBe(true);
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.currentPortal()).toBe('manager');
    expect(auth.currentUser()?.assignedHostelId).toBe('h-1');
    expect(auth.currentUser()?.staffTitle).toBe('Caretaker');
    expect(auth.homeRouteForUser()).toBe('/manager/dashboard');
    expect(auth.resolvePostLoginUrl(result.user!, '/admin/config')).toBe('/manager/dashboard');
    expect(auth.resolvePostLoginUrl(result.user!, '/manager/leave')).toBe('/manager/leave');
  });

  it('classifies 401 invalid, 403 ACCOUNT_INACTIVE, and 503 service errors', async () => {
    const invalidPromise = firstValueFrom(auth.login('u', 'bad'));
    httpMock
      .expectOne(`${environment.apiBaseUrl}/auth/login`)
      .flush({ success: false, message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    expect((await invalidPromise).errorKind).toBe('invalid');

    const inactivePromise = firstValueFrom(auth.login('u', 'pw'));
    httpMock
      .expectOne(`${environment.apiBaseUrl}/auth/login`)
      .flush(
        { success: false, message: 'Inactive', error: { code: 'ACCOUNT_INACTIVE' } },
        { status: 403, statusText: 'Forbidden' },
      );
    expect((await inactivePromise).errorKind).toBe('unavailable');

    const svcPromise = firstValueFrom(auth.login('u', 'pw'));
    httpMock
      .expectOne(`${environment.apiBaseUrl}/auth/login`)
      .flush({ success: false, message: 'Down' }, { status: 503, statusText: 'Service Unavailable' });
    expect((await svcPromise).errorKind).toBe('service');
  });

  it('sends X-Requested-With on refresh and retries 401 with rotated access token', async () => {
    auth.setSessionUser(
      {
        id: 'u-2',
        username: 'student-1',
        fullName: 'Student User',
        role: 'student',
        portal: 'student',
        studentId: 'stu-1',
      },
      'expired-token',
    );

    const dataPromise = firstValueFrom(api.get<{ status: string }>('students/me'));

    const firstReq = httpMock.expectOne(`${environment.apiBaseUrl}/students/me`);
    expect(firstReq.request.headers.get('Authorization')).toBe('Bearer expired-token');
    firstReq.flush({ success: false, message: 'Expired' }, { status: 401, statusText: 'Unauthorized' });

    const refreshReq = httpMock.expectOne(`${environment.apiBaseUrl}/auth/refresh`);
    expect(refreshReq.request.method).toBe('POST');
    expect(refreshReq.request.withCredentials).toBe(true);
    expect(refreshReq.request.headers.get('X-Requested-With')).toBe('XMLHttpRequest');
    refreshReq.flush({
      success: true,
      message: 'Refreshed',
      data: { accessToken: 'rotated-token' },
    });

    const retryReq = httpMock.expectOne(`${environment.apiBaseUrl}/students/me`);
    expect(retryReq.request.headers.get('Authorization')).toBe('Bearer rotated-token');
    retryReq.flush({ success: true, message: 'OK', data: { status: 'ok' } });

    const res = await dataPromise;
    expect(res.data.status).toBe('ok');
  });

  it('clears auth state if refresh fails and sends X-Requested-With on logout', async () => {
    auth.setSessionUser(
      { id: 's-1', username: '000001', fullName: 'Student', role: 'student' },
      'tok',
    );

    const refreshPromise = firstValueFrom(auth.refreshSession());
    const refreshReq = httpMock.expectOne(`${environment.apiBaseUrl}/auth/refresh`);
    expect(refreshReq.request.headers.get('X-Requested-With')).toBe('XMLHttpRequest');
    refreshReq.flush({ success: false, message: 'Revoked' }, { status: 401, statusText: 'Unauthorized' });

    expect(await refreshPromise).toBe(false);
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.accessToken()).toBeNull();

    auth.setSessionUser(
      { id: 's-1', username: '000001', fullName: 'Student', role: 'student' },
      'tok-2',
    );
    const logoutPromise = firstValueFrom(auth.logout());
    const logoutReq = httpMock.expectOne(`${environment.apiBaseUrl}/auth/logout`);
    expect(logoutReq.request.method).toBe('POST');
    expect(logoutReq.request.withCredentials).toBe(true);
    expect(logoutReq.request.headers.get('X-Requested-With')).toBe('XMLHttpRequest');
    logoutReq.flush({ success: true, message: 'OK', data: null });
    await logoutPromise;

    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.accessToken()).toBeNull();
    expect(auth.consumeSessionNotice()).toBe('signedout');
  });

  it('uses POST /api/v1/auth/refresh (not /auth/me) on session initialization', async () => {
    const initPromise = auth.ensureSessionInitialized();
    const req = httpMock.expectOne(`${environment.apiBaseUrl}/auth/refresh`);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('X-Requested-With')).toBe('XMLHttpRequest');
    req.flush({ success: false, message: 'No session' }, { status: 401, statusText: 'Unauthorized' });
    await initPromise;

    expect(auth.sessionChecked()).toBe(true);
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('keeps DevPreview strictly isolated from AuthService and blocks protected API calls', async () => {
    expect(devPreview.isEnabled).toBe(true);
    devPreview.enterPreview('student');

    expect(devPreview.isActive()).toBe(true);
    expect(devPreview.activePortal()).toBe('student');
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.currentUser()).toBeNull();
    expect(auth.accessToken()).toBeNull();

    // Protected backend call must be blocked immediately before hitting the network.
    let caught: ApiErrorResponse | null = null;
    try {
      await firstValueFrom(api.get('notifications'));
    } catch (e) {
      caught = e as ApiErrorResponse;
    }
    expect(caught?.error?.code).toBe('DEV_PREVIEW_BLOCKED');
    httpMock.expectNone(`${environment.apiBaseUrl}/notifications`);

    // Preview guard permits selected portal but still blocks cross-portal access.
    const dummyRoute = {} as ActivatedRouteSnapshot;
    const dummyState = { url: '/admin/config' } as RouterStateSnapshot;

    const studentGuardFn = portalGuard('student');
    expect(
      await TestBed.runInInjectionContext(() => studentGuardFn(dummyRoute, dummyState)),
    ).toBe(true);

    const adminGuardFn = portalGuard('admin');
    const blockedCross = await TestBed.runInInjectionContext(() =>
      adminGuardFn(dummyRoute, dummyState),
    );
    expect(router.serializeUrl(blockedCross as UrlTree)).toBe('/403');
  });

  it('enforces real authGuard, portalGuard, guestOnlyGuard, and confidentialComplaintsGuard', async () => {
    const dummyRoute = {} as ActivatedRouteSnapshot;
    const dummyState = { url: '/admin/config' } as RouterStateSnapshot;

    auth.setSessionUser(null);
    const unauthRes = await TestBed.runInInjectionContext(() => authGuard(dummyRoute, dummyState));
    expect(unauthRes instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(unauthRes as UrlTree)).toBe('/login?returnUrl=%2Fadmin%2Fconfig');

    auth.setSessionUser({ id: 's-1', username: '000001', fullName: 'Student', role: 'student' });
    const adminGuardFn = portalGuard('admin');
    const crossPortal = await TestBed.runInInjectionContext(() =>
      adminGuardFn(dummyRoute, dummyState),
    );
    expect(router.serializeUrl(crossPortal as UrlTree)).toBe('/403');

    const guestRes = await TestBed.runInInjectionContext(() => guestOnlyGuard(dummyRoute, dummyState));
    expect(router.serializeUrl(guestRes as UrlTree)).toBe('/student/dashboard');

    auth.setSessionUser({
      id: 'a-1',
      username: 'admin-basic',
      fullName: 'Admin One',
      role: 'admin',
      confidentialComplaintsAuthorized: false,
    });
    const confDenied = await TestBed.runInInjectionContext(() =>
      confidentialComplaintsGuard(dummyRoute, dummyState),
    );
    expect(router.serializeUrl(confDenied as UrlTree)).toBe('/403');

    auth.setSessionUser({
      id: 'a-2',
      username: 'admin-auth',
      fullName: 'Admin Two',
      role: 'admin',
      confidentialComplaintsAuthorized: true,
    });
    const confAllowed = await TestBed.runInInjectionContext(() =>
      confidentialComplaintsGuard(dummyRoute, dummyState),
    );
    expect(confAllowed).toBe(true);
  });

  it('normalizes real NestJS Contract 01 uppercase role/portal and identifier fields on login and refresh', async () => {
    const loginPromise = firstValueFrom(auth.login('mgr.hajveri', 'Password123!'));
    const loginReq = httpMock.expectOne(`${environment.apiBaseUrl}/auth/login`);
    loginReq.flush({
      success: true,
      message: 'Login successful',
      data: {
        accessToken: 'jwt-mgr',
        tokenType: 'Bearer',
        expiresInSeconds: 900,
        user: {
          id: 'u-mgr',
          identifier: 'mgr.hajveri',
          fullName: 'Hajveri Manager',
          role: 'HOSTEL_MANAGER',
          portal: 'MANAGER',
          staffTitle: 'MANAGER',
          assignedHostelId: 'h-hajveri',
          studentId: null,
        },
      },
    });

    const loginRes = await loginPromise;
    expect(loginRes.ok).toBe(true);
    expect(loginRes.user?.username).toBe('mgr.hajveri');
    expect(loginRes.user?.role).toBe('manager');
    expect(loginRes.user?.portal).toBe('manager');
    expect(auth.currentPortal()).toBe('manager');
    expect(auth.homeRouteForUser()).toBe('/manager/dashboard');

    const refreshPromise = firstValueFrom(auth.refreshSession());
    const refreshReq = httpMock.expectOne(`${environment.apiBaseUrl}/auth/refresh`);
    refreshReq.flush({
      success: true,
      message: 'Session refreshed successfully',
      data: {
        accessToken: 'jwt-admin',
        user: {
          id: 'u-admin',
          identifier: 'admin.hms',
          fullName: 'System Admin',
          role: 'SYSTEM_ADMIN',
          portal: 'ADMIN',
          staffTitle: 'ADMIN',
          assignedHostelId: null,
          studentId: null,
          confidentialComplaintsAuthorized: true,
        },
      },
    });

    expect(await refreshPromise).toBe(true);
    expect(auth.currentUser()?.username).toBe('admin.hms');
    expect(auth.currentPortal()).toBe('admin');
    expect(auth.homeRouteForUser()).toBe('/admin/dashboard');
    expect(auth.hasConfidentialAccess()).toBe(true);

    // Unauthorized SYSTEM_ADMIN must NOT fall back to confidential access
    const limitedLoginPromise = firstValueFrom(auth.login('admin.limited', 'Password123!'));
    httpMock.expectOne(`${environment.apiBaseUrl}/auth/login`).flush({
      success: true,
      message: 'Login successful',
      data: {
        accessToken: 'jwt-limited',
        user: {
          id: 'u-admin-2',
          identifier: 'admin.limited',
          fullName: 'Limited Admin',
          role: 'SYSTEM_ADMIN',
          portal: 'ADMIN',
          staffTitle: 'ADMIN',
          assignedHostelId: null,
          studentId: null,
          confidentialComplaintsAuthorized: false,
        },
      },
    });
    await limitedLoginPromise;
    expect(auth.hasConfidentialAccess()).toBe(false);

    const changePwdPromise = firstValueFrom(auth.changePassword('Password123!', 'NewStrong#2026'));
    const changeReq = httpMock.expectOne(`${environment.apiBaseUrl}/auth/change-password`);
    expect(changeReq.request.method).toBe('POST');
    expect(changeReq.request.body).toEqual({
      currentPassword: 'Password123!',
      newPassword: 'NewStrong#2026',
    });
    changeReq.flush({ success: true, message: 'OK', data: { changedAt: '2026-12-17T00:00:00Z', sessionsRevoked: true } });
    expect((await changePwdPromise).ok).toBe(true);
  });
});
