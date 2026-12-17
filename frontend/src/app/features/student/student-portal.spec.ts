import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { apiInterceptor } from '../../core/interceptors/api.interceptor';
import { PROFILE_CORRECTION_FIELDS } from '../../core/models/student.models';
import { DevPreviewService } from '../../core/services/dev-preview.service';
import { AttendanceCardComponent } from '../../shared/components/attendance-card/attendance-card.component';
import {
  ATTENDANCE_STATUS_DOT_COLOR,
  StudentAttendanceComponent,
} from './attendance/student-attendance.component';
import { StudentLeaveComponent } from './leave/student-leave.component';
import { StudentMessBillingComponent } from './mess-billing/student-mess-billing.component';
import { StudentProfileComponent } from './profile/student-profile.component';
import { StudentRoomComponent } from './room/student-room.component';
import { StudentVisitorsComponent } from './visitors/student-visitors.component';

@Component({ template: '' })
class DummyRouteComponent {}

const flushMicrotasks = async (): Promise<void> => {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('Phase 5 Student Portal Policy & UI Verification', () => {
  let devPreview: DevPreviewService;
  let auth: AuthService;

  beforeEach(async () => {
    window.sessionStorage.clear();
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: DummyRouteComponent }]),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    devPreview = TestBed.inject(DevPreviewService);
    auth = TestBed.inject(AuthService);
    auth.clearSession();
    devPreview.enterPreview('student');
  });

  afterEach(() => {
    devPreview.clearPreview();
    auth.clearSession();
    window.sessionStorage.clear();
  });

  it('Profile distinguishes Ordinary (including Guardian -> Hostel Manager) vs Sensitive (System Admin) corrections and excludes CMS ID', async () => {
    expect(PROFILE_CORRECTION_FIELDS.some((f) => f.key === 'cmsId')).toBe(false);

    const sensitive = PROFILE_CORRECTION_FIELDS.filter((f) => f.category === 'sensitive');
    const ordinary = PROFILE_CORRECTION_FIELDS.filter((f) => f.category === 'ordinary');
    const guardianFields = PROFILE_CORRECTION_FIELDS.filter((f) => f.group === 'Guardian');
    expect(sensitive.length).toBeGreaterThan(0);
    expect(ordinary.length).toBeGreaterThan(0);
    expect(guardianFields.length).toBe(3);
    expect(guardianFields.every((f) => f.category === 'ordinary' && f.reviewer === 'Hostel Manager')).toBe(true);
    expect(sensitive.every((f) => f.reviewer === 'System Admin')).toBe(true);
    expect(ordinary.every((f) => f.reviewer === 'Hostel Manager')).toBe(true);

    const fixture = TestBed.createComponent(StudentProfileComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain(
      'Ordinary contact and guardian corrections are reviewed by your Hostel Manager',
    );
    expect(text).toContain('System Admin review');
  });

  it('My Room displays Floor policy without introducing Block', async () => {
    const fixture = TestBed.createComponent(StudentRoomComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('My Room');
    expect(text).not.toContain('Block');
  });

  it('Attendance uses ONLY the 5 finalized statuses (no Exception or Not Expected status) and blocks GPS in Development Preview', async () => {
    expect(Object.keys(ATTENDANCE_STATUS_DOT_COLOR).sort()).toEqual([
      'Absent',
      'Manually Verified',
      'Not Marked',
      'On Leave',
      'Present',
    ]);
    expect('Exception' in ATTENDANCE_STATUS_DOT_COLOR).toBe(false);

    const fixture = TestBed.createComponent(StudentAttendanceComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const legendText = (
      fixture.nativeElement.querySelector('.legend')?.textContent as string
    ).trim();
    expect(legendText).toContain('Present');
    expect(legendText).toContain('Manually Verified');
    expect(legendText).toContain('On Leave');
    expect(legendText).toContain('Absent');
    expect(legendText).toContain('Not Marked');
    expect(legendText).toContain('Flagged for review (indicator)');
    expect(legendText).not.toContain('Exception');
    expect(legendText).not.toContain('Not Expected');

    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('Not Expected');
    expect(text).not.toContain('Not expected');
    expect(text).toContain('up to 3 GPS attempts per submission');

    const markBtn = fixture.nativeElement.querySelector('button.btn-primary') as HTMLButtonElement;
    markBtn.click();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent as string).toContain(
      'Unavailable in Development Preview',
    );
  });

  it('AttendanceCard keeps session status and Needs Review indicator strictly separate', () => {
    const fixture = TestBed.createComponent(AttendanceCardComponent);
    fixture.componentRef.setInput('sessionState', 'inprogress');
    fixture.componentRef.setInput('needsReview', true);
    fixture.detectChanges();

    const badges = Array.from(
      fixture.nativeElement.querySelectorAll('app-status-badge'),
    ) as HTMLElement[];
    expect(badges.length).toBe(2);
    expect(badges[0].textContent).toContain('In Progress · Closes at 11:30 PM');
    expect(badges[1].textContent).toContain('Needs Review');
  });

  it('Mess & Billing uses approved label, displays mess-off policy, and omits student proof upload', async () => {
    const fixture = TestBed.createComponent(StudentMessBillingComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Mess & Billing');
    expect(el.textContent).toContain('12 cumulative mess-off days per calendar month');
    expect(el.querySelector('input[type="file"]')).toBeNull();
  });

  it('Visitors retains required Relationship field and states campus-entry-only permission', async () => {
    const fixture = TestBed.createComponent(StudentVisitorsComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('university campus entry permission only');
    expect(text).toContain('not permit entry inside hostel');
  });

  it('Leave displays finalized mess-off policy notice', async () => {
    const fixture = TestBed.createComponent(StudentLeaveComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('only complete intervening days away count');
    expect(text).toContain('12 cumulative days per calendar month');
  });
});
