import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { apiInterceptor } from '../../../core/interceptors/api.interceptor';
import { environment } from '../../../../environments/environment';
import { DevPreviewService } from '../../../core/services/dev-preview.service';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    window.sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([
          { path: 'login', component: LoginComponent },
          { path: 'student/dashboard', children: [] },
        ]),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    TestBed.inject(DevPreviewService).clearPreview();
    window.sessionStorage.clear();
    httpMock.verify();
  });

  it('renders common login without role selector or demo accounts, and shows dev-only preview in dev config', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('#login-id')).toBeTruthy();
    expect(el.querySelector('#login-pw')).toBeTruthy();
    expect(el.querySelector('select')).toBeNull();
    expect(el.textContent).not.toContain('Demo accounts');
    expect(el.textContent).not.toContain('Forgot password');
    expect(el.textContent).toContain('Development Preview');
    expect(el.textContent).toContain('Preview Student Portal');
    expect(el.textContent).toContain('Preview Manager/Caretaker Portal');
    expect(el.textContent).toContain('Preview System Admin Portal');
  });

  it('validates missing required fields and toggles password visibility', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(el.textContent).toContain('Enter your username or CMS ID');

    const pwInput = el.querySelector<HTMLInputElement>('#login-pw')!;
    const toggleBtn = el.querySelector<HTMLButtonElement>('button[aria-label="Show password"]')!;
    expect(pwInput.type).toBe('password');
    toggleBtn.click();
    fixture.detectChanges();
    expect(pwInput.type).toBe('text');
  });

  it('shows session expired notice and handles 401 invalid, 403 ACCOUNT_INACTIVE, and 503 service errors', async () => {
    const auth = TestBed.inject(AuthService);
    auth.handleSessionExpired();

    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.textContent).toContain('Your session has ended. Sign in again to continue.');

    const submitWith = async (
      status: number,
      body: Record<string, unknown>,
    ): Promise<void> => {
      const idInput = el.querySelector<HTMLInputElement>('#login-id')!;
      const pwInput = el.querySelector<HTMLInputElement>('#login-pw')!;
      idInput.value = 'test-id';
      idInput.dispatchEvent(new Event('input'));
      pwInput.value = 'test-pass';
      pwInput.dispatchEvent(new Event('input'));

      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      fixture.detectChanges();

      const req = httpMock.expectOne(`${environment.apiBaseUrl}/auth/login`);
      req.flush(body, { status, statusText: 'Error' });
      await fixture.whenStable();
      fixture.detectChanges();
    };

    await submitWith(401, { success: false, message: 'Invalid' });
    expect(el.textContent).toContain(
      'The username or password is incorrect. Check both and try again.',
    );

    await submitWith(403, {
      success: false,
      message: 'Account inactive',
      error: { code: 'ACCOUNT_INACTIVE' },
    });
    expect(el.textContent).toContain(
      'This account cannot sign in right now. Contact your hostel office or the System Admin.',
    );

    await submitWith(503, { success: false, message: 'Unavailable' });
    expect(el.textContent).toContain(
      'HMS could not be reached. Check your connection and try again.',
    );
  });
});
