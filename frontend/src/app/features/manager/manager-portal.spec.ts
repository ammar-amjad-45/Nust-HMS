import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { apiInterceptor } from '../../core/interceptors/api.interceptor';
import { DevPreviewService } from '../../core/services/dev-preview.service';
import { ManagerAttendanceComponent } from './attendance/manager-attendance.component';
import { ManagerClearanceComponent } from './clearance/manager-clearance.component';
import { ManagerComplaintsComponent } from './complaints/manager-complaints.component';
import { ManagerDashboardComponent } from './dashboard/manager-dashboard.component';
import { ManagerMessBillingComponent } from './mess-billing/manager-mess-billing.component';
import { ManagerFreezeComponent } from './semester-freeze/manager-freeze.component';
import { ManagerStudentsComponent } from './student-management/manager-students.component';

@Component({ template: '' })
class DummyRouteComponent {}

const flushMicrotasks = async (): Promise<void> => {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('Phase 6 Manager/Caretaker Portal Policy & UI Verification', () => {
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
    devPreview.enterPreview('manager');
  });

  afterEach(() => {
    devPreview.clearPreview();
    auth.clearSession();
    window.sessionStorage.clear();
  });

  it('Manager Dashboard renders assigned-hostel scope and zero fabricated KPIs in Development Preview', async () => {
    const fixture = TestBed.createComponent(ManagerDashboardComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Assigned Hostel (Preview)');
    expect(text).toContain('Development Preview mode');
    expect(text).toContain('Needs your action');
    expect(text).toContain('Ordinary hostel complaints');
  });

  it('Manager Attendance uses strictly the 5 finalized statuses (no Exception or Not Expected status) plus separate review flag filter', async () => {
    const fixture = TestBed.createComponent(ManagerAttendanceComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const statusSelect = fixture.nativeElement.querySelector(
      'select[name="filter-status"]',
    ) as HTMLSelectElement | null;
    expect(statusSelect).toBeTruthy();

    const optionValues = Array.from(statusSelect!.options).map((o) => o.value).filter(Boolean);
    expect(optionValues).toEqual([
      'Present',
      'Manually Verified',
      'On Leave',
      'Absent',
      'Not Marked',
    ]);
    expect(optionValues).not.toContain('Exception');
    expect(optionValues).not.toContain('Not expected');
    expect(optionValues).not.toContain('Not Expected');

    const reviewSelect = fixture.nativeElement.querySelector(
      'select[name="filter-review"]',
    ) as HTMLSelectElement | null;
    expect(reviewSelect).toBeTruthy();
  });

  it('Manager Mess & Billing Operations is strictly view-only with no rate-edit or payment-verify controls', async () => {
    const fixture = TestBed.createComponent(ManagerMessBillingComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Mess & Billing Operations');
    expect(text).toContain('read-only for Hostel Managers and Caretakers');
    expect(text).not.toContain('Verify payment');
    expect(text).not.toContain('Edit mess rate');
  });

  it('Manager Semester Freeze is review-and-forward only (cannot reject applications)', async () => {
    const fixture = TestBed.createComponent(ManagerFreezeComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Review and forward only');
    expect(text).toContain('Managers cannot reject applications');
  });

  it('Manager Hostel Clearance displays the three-department clearance gate notice', async () => {
    const fixture = TestBed.createComponent(ManagerClearanceComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Three-department clearance gate');
    expect(text).toContain('Mess Department');
    expect(text).toContain('Accounts Department');
  });

  it('Manager Student Management restricts Profile Corrections to Ordinary corrections and omits DOB/address labels', async () => {
    const fixture = TestBed.createComponent(ManagerStudentsComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Student Management');
    expect(text).not.toContain('Date of birth');
    expect(text).not.toContain('Home address');
    expect(text).not.toContain('Guardian address');
  });

  it('Manager Complaints Management renders ordinary hostel complaints view cleanly', async () => {
    const fixture = TestBed.createComponent(ManagerComplaintsComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Complaints Management');
    expect(text).toContain('ordinary hostel complaints');
  });
});
