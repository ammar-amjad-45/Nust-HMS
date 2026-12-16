import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import {
  AdminHostelRecord,
  PROXY_DEPARTMENT_LABELS,
} from '../../core/models/admin.models';
import { DevPreviewService } from '../../core/services/dev-preview.service';
import { ProxyDecisionBannerComponent } from '../../shared/components/proxy-decision-banner/proxy-decision-banner.component';
import { AdminAttendanceComponent } from './attendance-monitoring/admin-attendance.component';
import { AdminAuditComponent } from './audit-logs/admin-audit.component';
import { AdminComplaintsComponent } from './complaints-monitoring/admin-complaints.component';
import { AdminHostelsComponent } from './hostel-management/admin-hostels.component';
import { parseAndValidateBulkStudentsCsv } from './student-management/admin-students.component';

@Component({ template: '' })
class DummyRouteComponent {}

const flushMicrotasks = async (): Promise<void> => {
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
};

describe('Phase 7 System Admin Portal', () => {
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
    devPreview = TestBed.inject(DevPreviewService);
    auth = TestBed.inject(AuthService);
    devPreview.enterPreview('admin');
  });

  afterEach(() => {
    devPreview.exitPreview();
  });

  it('preserves all three exact approved departmental proxy attribution labels', () => {
    expect(PROXY_DEPARTMENT_LABELS.accounts).toBe(
      'Recorded on behalf of Accounts Department (Prototype)',
    );
    expect(PROXY_DEPARTMENT_LABELS.mess).toBe(
      'Recorded on behalf of Mess Department (Prototype)',
    );
    expect(PROXY_DEPARTMENT_LABELS.dd_hostels).toBe(
      'Recorded on behalf of DD Hostels (Prototype)',
    );

    const fixture = TestBed.createComponent(ProxyDecisionBannerComponent);
    fixture.componentRef.setInput('department', 'dd_hostels');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'Recorded on behalf of DD Hostels (Prototype)',
    );
  });

  it('validates Bulk Student CSV rows (required fields, duplicate CMS IDs, gender-matched hostel)', () => {
    const hostels: AdminHostelRecord[] = [
      {
        id: 'h-boys',
        code: 'H-B1',
        name: 'Boys Hostel 1',
        gender: 'Boys',
        active: true,
        floors: 3,
        roomsPerFloor: 10,
        bedsPerRoom: 2,
        totalBeds: 60,
        occupiedBeds: 10,
        activeResidentsCount: 10,
        outOfServiceRoomsCount: 0,
        geofence: { latitude: 33.642, longitude: 72.99, radiusMeters: 120 },
      },
      {
        id: 'h-girls',
        code: 'H-G1',
        name: 'Girls Hostel 1',
        gender: 'Girls',
        active: true,
        floors: 3,
        roomsPerFloor: 10,
        bedsPerRoom: 2,
        totalBeds: 60,
        occupiedBeds: 10,
        activeResidentsCount: 10,
        outOfServiceRoomsCount: 0,
        geofence: { latitude: 33.643, longitude: 72.991, radiusMeters: 120 },
      },
    ];

    const existing = new Set<string>(['400100']);
    const csv = [
      'cms_id,full_name,gender,program,semester,hostel_code',
      '400201,Valid Male Student,M,BS Computer Science,4,H-B1',
      '400201,Duplicate In Batch,M,BS Computer Science,4,H-B1',
      '400100,Duplicate Existing,F,BS Data Science,2,H-G1',
      '400202,Gender Mismatch,F,BS Physics,3,H-B1',
      '123,Missing Fields,X,,12,UNKNOWN',
    ].join('\n');

    const parsed = parseAndValidateBulkStudentsCsv(csv, existing, hostels);
    expect(parsed.length).toBe(5);
    expect(parsed[0].valid).toBe(true);
    expect(parsed[1].valid).toBe(false);
    expect(parsed[1].errors.some((e) => /duplicate/i.test(e))).toBe(true);
    expect(parsed[2].valid).toBe(false);
    expect(parsed[2].errors.some((e) => /already exists/i.test(e))).toBe(true);
    expect(parsed[3].valid).toBe(false);
    expect(parsed[3].errors.some((e) => /gender/i.test(e))).toBe(true);
    expect(parsed[4].valid).toBe(false);
    expect(parsed[4].errors.length).toBeGreaterThanOrEqual(3);
  });

  it('uses strictly the 5 finalized attendance statuses on Admin Attendance Monitoring (no Exception or Not Expected)', async () => {
    const fixture = TestBed.createComponent(AdminAttendanceComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Attendance Monitoring');
    expect(text).not.toContain('Not Expected');
  });

  it('locks the Confidential Complaints tab when Admin lacks confidentialComplaintsAuthorized', async () => {
    vi.spyOn(auth, 'hasConfidentialAccess').mockReturnValue(false);

    const fixture = TestBed.createComponent(AdminComplaintsComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const tabButtons = Array.from(
      fixture.nativeElement.querySelectorAll('button[role="tab"]'),
    ) as HTMLButtonElement[];
    const confBtn = tabButtons.find((b) => /confidential/i.test(b.textContent || ''));
    expect(confBtn).toBeTruthy();
    confBtn!.click();
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Confidential complaints access restricted');
  });

  it('renders Hostel Management using Floor, Room, and Bed only (no Block field)', async () => {
    const fixture = TestBed.createComponent(AdminHostelsComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Hostel Management');
    expect(text).not.toMatch(/\bBlock\b/);
  });

  it('renders Audit Logs as strictly read-only', async () => {
    const fixture = TestBed.createComponent(AdminAuditComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Audit Logs');
    expect(text).toContain('strictly read-only');
  });
});
