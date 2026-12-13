import { Injectable, inject } from '@angular/core';
import { catchError, firstValueFrom, map, of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import {
  Contract01StudentProfileDto,
  mapAttendanceStatus,
  mapContract01ProfileToUi,
  mapInvoiceStatus,
  parsePkrAmount,
  toContractPaymentChannel,
  toPktIsoTimestamp,
} from '../mappers/contract-mappers';
import { ApiErrorResponse } from '../models/api.models';
import {
  CreateClearanceRequestPayload,
  CreateComplaintRequestPayload,
  CreateFreezeRequestPayload,
  CreateLeaveRequestPayload,
  CreateMaintenanceRequestPayload,
  CreateMealFeedbackPayload,
  CreateProfileCorrectionPayload,
  CreateVehicleRequestPayload,
  CreateVisitorRequestPayload,
  LeaveCancellationPayload,
  LeaveExtensionPayload,
  MealFeedbackRecord,
  MessBillingOverview,
  MessInvoice,
  MessMenuOverview,
  StudentAnnouncement,
  StudentAttendanceOverview,
  StudentDashboardOverview,
  StudentMonthlyAttendanceSummary,
  StudentNightAttendance,
  StudentProfile,
  StudentRequestRecord,
  StudentRequestType,
  StudentRoomDetails,
  SubmitAttendanceGpsPayload,
  SubmitPaymentReferencePayload,
} from '../models/student.models';
import { ApiClientService } from './api-client.service';
import { DevPreviewService } from './dev-preview.service';

export interface StudentServiceResult<T> {
  readonly ok: boolean;
  readonly data: T | null;
  readonly error: string | null;
  readonly isPreviewUnavailable: boolean;
}

const PREVIEW_UNAVAILABLE_MESSAGE =
  'Backend operations are unavailable in Development Preview mode.';

const CONTRACT_09_PENDING_MESSAGE =
  'This workflow is pending Backend Contract 09 and is not yet available on the server.';

/**
 * Centralized API-ready service for all Student Portal operations aligned to Contracts 01–08.
 *
 * Contract 09 reserved (not invented):
 * - Profile Correction Requests (`submitProfileCorrection`)
 *
 * Strict Development Preview rule:
 * - When `DevPreviewService.isActive()` and no real authenticated session exists,
 *   methods return `{ ok: false, isPreviewUnavailable: true }` immediately with zero HTTP calls.
 */
@Injectable({ providedIn: 'root' })
export class StudentPortalService {
  private readonly api = inject(ApiClientService);
  private readonly devPreview = inject(DevPreviewService);
  private readonly auth = inject(AuthService);

  isPreviewModeOnly(): boolean {
    return this.devPreview.isActive() && !this.auth.isAuthenticated();
  }

  // -------------------------------------------------------------------------
  // Profile & Room (Contract 01 & Contract 02)
  // -------------------------------------------------------------------------

  // Contract 01: GET /api/v1/students/me
  async getMyProfile(): Promise<StudentServiceResult<StudentProfile>> {
    const res = await this.runGet<Contract01StudentProfileDto | StudentProfile>('students/me');
    if (res.ok && res.data && 'personal' in res.data) {
      return {
        ...res,
        data: mapContract01ProfileToUi(res.data as Contract01StudentProfileDto),
      };
    }
    return res as StudentServiceResult<StudentProfile>;
  }

  // Contract 08: GET /api/v1/dashboard/student
  getDashboardOverview(): Promise<StudentServiceResult<StudentDashboardOverview>> {
    return this.runGet<StudentDashboardOverview>('dashboard/student');
  }

  // Contract 02: GET /api/v1/students/me/room
  getMyRoom(): Promise<StudentServiceResult<StudentRoomDetails>> {
    return this.runGet<StudentRoomDetails>('students/me/room');
  }

  // [Pending Contract 09] Student profile correction requests are reserved for Contract 09.
  submitProfileCorrection(
    _payload: CreateProfileCorrectionPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    if (this.isPreviewModeOnly()) {
      return Promise.resolve(this.previewBlocked<StudentRequestRecord>());
    }
    return Promise.resolve({
      ok: false,
      data: null,
      error: CONTRACT_09_PENDING_MESSAGE,
      isPreviewUnavailable: false,
    });
  }

  // -------------------------------------------------------------------------
  // Attendance (Contract 03)
  // -------------------------------------------------------------------------

  // Contract 03: GET /api/v1/attendance/me/today
  async getAttendanceOverview(): Promise<StudentServiceResult<StudentAttendanceOverview>> {
    const res = await this.runGet<Record<string, unknown>>('attendance/me/today');
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentAttendanceOverview>;
    }
    const raw = res.data;
    if ('session' in raw && 'hostelAssigned' in raw) {
      return res as unknown as StudentServiceResult<StudentAttendanceOverview>;
    }
    const win = (raw['window'] as Record<string, unknown> | undefined) ?? {};
    const record = (raw['record'] as Record<string, unknown> | null) ?? null;
    const isOpen = Boolean(win['isWindowOpen']);
    const startLabel = String(win['windowStartTime'] ?? '22:30');
    const endLabel = String(win['windowEndTime'] ?? '23:30');
    const maxAttempts = Number(win['maxGpsAttempts'] ?? 3);
    const mapped: StudentAttendanceOverview = {
      hostelAssigned: true,
      roomAllocated: true,
      session: {
        state: isOpen ? 'inprogress' : 'completed',
        windowStartLabel: startLabel,
        windowEndLabel: endLabel,
        accuracyThresholdMeters: Number(win['gpsAccuracyThresholdMeters'] ?? 50),
        maxAttemptsPerSubmission: maxAttempts,
        canSubmitNow: isOpen && !record,
      },
      // Decision P4: `record: null` maps explicitly to `Not Marked`.
      tonight: {
        date: String(raw['attendanceDate'] ?? ''),
        status: mapAttendanceStatus(record ? String(record['status']) : null),
        needsReview: Boolean(raw['manualVerificationRecommended']),
        method: (record?.['verificationMethod'] as 'GPS' | 'Manual' | null) ?? null,
        verifiedAt: (record?.['submittedAt'] as string | null) ?? null,
        accuracyMeters: (record?.['accuracyMeters'] as number | null) ?? null,
        manualReason: (record?.['manualReason'] as string | null) ?? null,
        attemptsUsed: Number(raw['attemptsUsed'] ?? 0),
        maxAttemptsPerSubmission: maxAttempts,
        attempts: Array.isArray(raw['attempts']) ? (raw['attempts'] as StudentNightAttendance['attempts']) : [],
      },
      recentRecords: [],
    };
    return { ...res, data: mapped };
  }

  // Contract 03: GET /api/v1/attendance/me/history?month=MM&year=YYYY
  async getAttendanceCalendar(
    period: string,
  ): Promise<StudentServiceResult<StudentMonthlyAttendanceSummary>> {
    const [yearStr, monthStr] = period.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    const res = await this.runGet<Record<string, unknown>>('attendance/me/history', {
      month: Number.isFinite(month) ? month : undefined,
      year: Number.isFinite(year) ? year : undefined,
    });
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentMonthlyAttendanceSummary>;
    }
    const raw = res.data;
    if ('days' in raw && 'presentCount' in raw) {
      return res as unknown as StudentServiceResult<StudentMonthlyAttendanceSummary>;
    }
    const summary = (raw['summary'] as Record<string, unknown> | undefined) ?? {};
    const records = Array.isArray(raw['records'])
      ? (raw['records'] as Record<string, unknown>[])
      : [];
    const mapped: StudentMonthlyAttendanceSummary = {
      period,
      presentCount: Number(summary['totalPresentGps'] ?? 0),
      manuallyVerifiedCount: Number(summary['totalPresentManual'] ?? 0),
      onLeaveCount: Number(summary['totalOnLeave'] ?? 0),
      absentCount: Number(summary['totalAbsent'] ?? 0),
      derivedUnrecordedPastDays: Number(summary['derivedUnrecordedPastDays'] ?? 0),
      notMarkedCount: 0,
      days: records.map((r) => ({
        date: String(r['attendanceDate'] ?? ''),
        status: mapAttendanceStatus(String(r['status'] ?? '')),
        needsReview: false,
      })),
    };
    return { ...res, data: mapped };
  }

  // Contract 03: POST /api/v1/attendance/gps
  submitAttendanceGps(
    payload: SubmitAttendanceGpsPayload,
  ): Promise<StudentServiceResult<StudentNightAttendance>> {
    return this.runPost<
      StudentNightAttendance,
      { latitude: number; longitude: number; accuracyMeters: number }
    >('attendance/gps', {
      latitude: payload.latitude,
      longitude: payload.longitude,
      accuracyMeters: payload.accuracyMeters,
    });
  }

  // -------------------------------------------------------------------------
  // Mess & Billing + Mess Menu (Contract 05)
  // -------------------------------------------------------------------------

  // Contract 05: GET /api/v1/mess/invoices/me
  async getMessBilling(): Promise<StudentServiceResult<MessBillingOverview>> {
    const res = await this.runGet<Record<string, unknown>>('mess/invoices/me');
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<MessBillingOverview>;
    }
    const raw = res.data;
    if ('currentInvoice' in raw && 'invoiceHistory' in raw) {
      return res as unknown as StudentServiceResult<MessBillingOverview>;
    }
    const rawInvoices = Array.isArray(raw['invoices'])
      ? (raw['invoices'] as Record<string, unknown>[])
      : [];
    const mappedInvoices: MessInvoice[] = rawInvoices.map((inv) => ({
      id: String(inv['id'] ?? inv['invoiceId'] ?? ''),
      period: String(inv['billingMonth'] ?? inv['period'] ?? ''),
      billingPeriodLabel: String(inv['billingMonth'] ?? inv['period'] ?? ''),
      status: mapInvoiceStatus(String(inv['status'] ?? '')),
      issuedOn: String(inv['issueDate'] ?? inv['issuedOn'] ?? ''),
      dueOn: String(inv['dueDate'] ?? inv['dueOn'] ?? ''),
      oneBillReference: String(inv['oneBillReference'] ?? ''),
      baseMessChargesPkr: parsePkrAmount(inv['baseAmountPkr'] as string | number),
      dailyRatePkr: parsePkrAmount(inv['dailyRateSnapshot'] as string | number),
      billedDays: Number(inv['billedDays'] ?? 30),
      approvedMessOffDays: Number(inv['approvedMessOffDays'] ?? 0),
      messOffDeductionPkr: parsePkrAmount(inv['messOffDeductionPkr'] as string | number),
      fines: [],
      totalPayablePkr: parsePkrAmount(inv['totalPayablePkr'] as string | number),
      payment: inv['submittedReference']
        ? {
            channel:
              String(inv['paymentChannel'] ?? '').toUpperCase() === 'ONE_BILL'
                ? '1BILL'
                : 'Bank deposit',
            transactionReference: String(inv['submittedReference']),
            paidOn: String(inv['paidAt'] ?? ''),
            amountPkr: parsePkrAmount(inv['totalPayablePkr'] as string | number),
          }
        : null,
    }));
    const overview: MessBillingOverview = {
      currentInvoice: mappedInvoices[0] ?? null,
      invoiceHistory: mappedInvoices,
      maxMessOffDaysPerMonth: 12,
    };
    return { ...res, data: overview };
  }

  // Contract 05: GET /api/v1/mess/invoices/:id/challan-pdf (Blob download)
  async downloadChallanPdf(invoiceId: string): Promise<StudentServiceResult<Blob>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<Blob>();
    }
    return firstValueFrom(
      this.api.getBlob(`mess/invoices/${encodeURIComponent(invoiceId)}/challan-pdf`).pipe(
        map((blob): StudentServiceResult<Blob> => ({
          ok: true,
          data: blob,
          error: null,
          isPreviewUnavailable: false,
        })),
        catchError((err: ApiErrorResponse) => of(this.mapError<Blob>(err))),
      ),
    );
  }

  // Contract 05: POST /api/v1/mess/invoices/:id/mark-pending-verification
  submitPaymentReference(
    payload: SubmitPaymentReferencePayload,
  ): Promise<StudentServiceResult<MessInvoice>> {
    return this.runPost<
      MessInvoice,
      {
        paymentChannel: 'ASKARI_BANK' | 'ONE_BILL' | 'OTHER_BANK';
        submittedReference: string;
        paidAt?: string;
        remarks?: string;
      }
    >(`mess/invoices/${encodeURIComponent(payload.invoiceId)}/mark-pending-verification`, {
      paymentChannel: toContractPaymentChannel(payload.channel),
      submittedReference: payload.transactionReference.trim(),
      paidAt: payload.paidOn ? toPktIsoTimestamp(payload.paidOn, '12:00:00') : undefined,
    });
  }

  // Contract 05: GET /api/v1/mess/menu
  getMessMenu(): Promise<StudentServiceResult<MessMenuOverview>> {
    return this.runGet<MessMenuOverview>('mess/menu');
  }

  // Contract 05: POST /api/v1/mess/feedback
  submitMealFeedback(
    payload: CreateMealFeedbackPayload,
  ): Promise<StudentServiceResult<MealFeedbackRecord>> {
    return this.runPost<
      MealFeedbackRecord,
      {
        mealDate: string;
        mealType: string;
        category: string;
        rating: number;
        comment: string;
      }
    >('mess/feedback', {
      mealDate: payload.date,
      mealType: payload.meal.toUpperCase(),
      category: 'FOOD_QUALITY',
      rating: payload.rating,
      comment: (payload.comment ?? '').trim(),
    });
  }

  // -------------------------------------------------------------------------
  // Announcements (Contract 07)
  // -------------------------------------------------------------------------

  // Contract 07: GET /api/v1/announcements
  getAnnouncements(): Promise<StudentServiceResult<readonly StudentAnnouncement[]>> {
    return this.runGet<readonly StudentAnnouncement[]>('announcements');
  }

  // Note: Contract 07 tracks read state on `/notifications/:id/read`; announcements have no per-announcement read endpoint.
  markAnnouncementRead(announcementId: string): Promise<StudentServiceResult<null>> {
    return this.runPatch<null, Record<string, never>>(
      `notifications/${encodeURIComponent(announcementId)}/read`,
      {},
    );
  }

  // -------------------------------------------------------------------------
  // Student Requests (Contracts 04, 06, 07, 08)
  // -------------------------------------------------------------------------

  async getMyRequests(
    type?: StudentRequestType,
  ): Promise<StudentServiceResult<readonly StudentRequestRecord[]>> {
    const endpointMap: Partial<Record<StudentRequestType, string>> = {
      leave: 'leaves/me',
      visitor: 'visitors/me',
      vehicle: 'vehicles/me',
      maintenance: 'maintenance/me',
      complaint: 'complaints/me',
      freeze: 'semester-freezes/me',
      clearance: 'clearance/me',
    };
    if (type === 'correction') {
      if (this.isPreviewModeOnly()) {
        return this.previewBlocked<readonly StudentRequestRecord[]>();
      }
      return { ok: true, data: [], error: null, isPreviewUnavailable: false };
    }
    if (type && endpointMap[type]) {
      return this.runGet<readonly StudentRequestRecord[]>(endpointMap[type]!);
    }
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<readonly StudentRequestRecord[]>();
    }
    const results = await Promise.all(
      Object.values(endpointMap).map((ep) => this.runGet<readonly StudentRequestRecord[]>(ep!)),
    );
    const combined = results.flatMap((r) => (r.ok && Array.isArray(r.data) ? r.data : []));
    const firstError = results.find((r) => !r.ok && !r.isPreviewUnavailable)?.error ?? null;
    if (combined.length === 0 && firstError) {
      return { ok: false, data: null, error: firstError, isPreviewUnavailable: false };
    }
    return { ok: true, data: combined, error: null, isPreviewUnavailable: false };
  }

  // Contract 04: POST /api/v1/leaves
  submitLeaveRequest(
    payload: CreateLeaveRequestPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    return this.runPost<
      StudentRequestRecord,
      {
        departureAt: string;
        expectedReturnAt: string;
        destination: string;
        reason: string;
        supportingDocumentUrl: string | null;
      }
    >('leaves', {
      departureAt: toPktIsoTimestamp(payload.departureDate, '10:00:00'),
      expectedReturnAt: toPktIsoTimestamp(payload.returnDate, '18:00:00'),
      destination: payload.destination.trim(),
      reason: payload.reason.trim(),
      supportingDocumentUrl: null,
    });
  }

  // Contract 04: POST /api/v1/leaves/:id/cancel
  cancelLeaveRequest(
    payload: LeaveCancellationPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    return this.runPost<StudentRequestRecord, { reason: string }>(
      `leaves/${encodeURIComponent(payload.requestId)}/cancel`,
      { reason: payload.reason.trim() },
    );
  }

  // Contract 04: POST /api/v1/leaves/:id/extensions
  requestLeaveExtension(
    payload: LeaveExtensionPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    return this.runPost<StudentRequestRecord, { requestedReturnAt: string; reason: string }>(
      `leaves/${encodeURIComponent(payload.requestId)}/extensions`,
      {
        requestedReturnAt: toPktIsoTimestamp(payload.newReturnDate, '18:00:00'),
        reason: payload.reason.trim(),
      },
    );
  }

  // Contract 06: POST /api/v1/visitors (Decision P1: includes visitorCnic, visitorPhone, expectedArrivalTime)
  submitVisitorRequest(
    payload: CreateVisitorRequestPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    return this.runPost<StudentRequestRecord, CreateVisitorRequestPayload>('visitors', {
      visitorName: payload.visitorName.trim(),
      visitorCnic: payload.visitorCnic.trim(),
      visitorPhone: payload.visitorPhone.trim(),
      relationship: payload.relationship.trim(),
      visitDate: payload.visitDate,
      expectedArrivalTime: payload.expectedArrivalTime,
      purpose: payload.purpose.trim(),
    });
  }

  // Contract 06: POST /api/v1/vehicles
  submitVehicleRequest(
    payload: CreateVehicleRequestPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    return this.runPost<
      StudentRequestRecord,
      {
        registrationNumber: string;
        vehicleType: string;
        makeModel: string;
        colour: string;
        ownershipInfo: string;
        engineNumber?: string;
        chassisNumber?: string;
        drivingLicenceNumber?: string;
        parkingReason?: string;
        documentUrls: readonly string[];
      }
    >('vehicles', {
      registrationNumber: payload.registrationNumber.trim().toUpperCase(),
      vehicleType: payload.vehicleType.toUpperCase(),
      makeModel: payload.makeAndModel.trim(),
      colour: payload.colour.trim(),
      ownershipInfo: payload.ownershipInfo.trim(),
      engineNumber: payload.engineNumber?.trim() || undefined,
      chassisNumber: payload.chassisNumber?.trim() || undefined,
      drivingLicenceNumber: payload.drivingLicenceNumber?.trim() || undefined,
      parkingReason: payload.supportingInfo?.trim() || undefined,
      documentUrls: [],
    });
  }

  // Contract 06: POST /api/v1/maintenance
  submitMaintenanceRequest(
    payload: CreateMaintenanceRequestPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    return this.runPost<
      StudentRequestRecord,
      {
        category: string;
        locationDescription: string;
        description: string;
        photoUrls: readonly string[];
      }
    >('maintenance', {
      category: payload.category.toUpperCase(),
      locationDescription: payload.location.trim(),
      description: payload.description.trim(),
      photoUrls: [],
    });
  }

  // Contract 06: POST /api/v1/maintenance/:id/confirm-resolution
  confirmMaintenanceResolution(
    requestId: string,
    remarks?: string,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    return this.runPost<StudentRequestRecord, { remarks?: string }>(
      `maintenance/${encodeURIComponent(requestId)}/confirm-resolution`,
      remarks?.trim() ? { remarks: remarks.trim() } : {},
    );
  }

  // Contract 06: POST /api/v1/maintenance/:id/reopen
  reopenMaintenanceRequest(
    requestId: string,
    reason: string,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    return this.runPost<StudentRequestRecord, { reason: string }>(
      `maintenance/${encodeURIComponent(requestId)}/reopen`,
      { reason: reason.trim() },
    );
  }

  // Contract 07: POST /api/v1/complaints (`ADMIN_GRIEVANCE` triggers confidentiality against Manager)
  submitComplaintRequest(
    payload: CreateComplaintRequestPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    const category =
      payload.confidential || payload.route === 'manager'
        ? 'ADMIN_GRIEVANCE'
        : payload.category.toUpperCase().replace(/\s+/g, '_');
    return this.runPost<
      StudentRequestRecord,
      {
        category: string;
        subject: string;
        description: string;
        attachmentUrls: readonly string[];
      }
    >('complaints', {
      category,
      subject: payload.subject.trim(),
      description: payload.description.trim(),
      attachmentUrls: [],
    });
  }

  // Contract 08: POST /api/v1/semester-freezes
  submitFreezeRequest(
    payload: CreateFreezeRequestPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    return this.runPost<
      StudentRequestRecord,
      {
        leavingDate: string;
        expectedRejoinDate: string;
        reason: string;
        supportingDocumentUrl: string | null;
      }
    >('semester-freezes', {
      leavingDate: payload.leavingDate,
      expectedRejoinDate: payload.expectedRejoinDate,
      reason: payload.reason.trim(),
      supportingDocumentUrl: null,
    });
  }

  // Contract 08: POST /api/v1/clearance
  submitClearanceRequest(
    payload: CreateClearanceRequestPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    return this.runPost<
      StudentRequestRecord,
      { plannedCheckoutDate: string; reason: string }
    >('clearance', {
      plannedCheckoutDate: payload.vacateDate,
      reason: payload.reason.trim(),
    });
  }

  // -------------------------------------------------------------------------
  // Internal Execution Helpers
  // -------------------------------------------------------------------------

  private previewBlocked<T>(): StudentServiceResult<T> {
    return {
      ok: false,
      data: null,
      error: PREVIEW_UNAVAILABLE_MESSAGE,
      isPreviewUnavailable: true,
    };
  }

  private async runGet<T>(
    endpoint: string,
    params?: Record<string, string | number | boolean | null | undefined>,
  ): Promise<StudentServiceResult<T>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<T>();
    }
    return firstValueFrom(
      this.api.get<T>(endpoint, params).pipe(
        map((res): StudentServiceResult<T> => ({
          ok: true,
          data: res.data ?? null,
          error: null,
          isPreviewUnavailable: false,
        })),
        catchError((err: ApiErrorResponse) => of(this.mapError<T>(err))),
      ),
    );
  }

  private async runPost<T, B>(endpoint: string, body: B): Promise<StudentServiceResult<T>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<T>();
    }
    return firstValueFrom(
      this.api.post<T, B>(endpoint, body).pipe(
        map((res): StudentServiceResult<T> => ({
          ok: true,
          data: res.data ?? null,
          error: null,
          isPreviewUnavailable: false,
        })),
        catchError((err: ApiErrorResponse) => of(this.mapError<T>(err))),
      ),
    );
  }

  private async runPatch<T, B>(endpoint: string, body: B): Promise<StudentServiceResult<T>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<T>();
    }
    return firstValueFrom(
      this.api.patch<T, B>(endpoint, body).pipe(
        map((res): StudentServiceResult<T> => ({
          ok: true,
          data: res.data ?? null,
          error: null,
          isPreviewUnavailable: false,
        })),
        catchError((err: ApiErrorResponse) => of(this.mapError<T>(err))),
      ),
    );
  }

  private mapError<T>(err: ApiErrorResponse): StudentServiceResult<T> {
    const code = String(err?.error?.code ?? '');
    if (code === 'DEV_PREVIEW_BLOCKED') {
      return this.previewBlocked<T>();
    }
    return {
      ok: false,
      data: null,
      error: err?.message || 'Unable to complete the request. Please try again later.',
      isPreviewUnavailable: false,
    };
  }
}
