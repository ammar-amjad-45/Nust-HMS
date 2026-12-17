import { Injectable, inject } from '@angular/core';
import { catchError, firstValueFrom, map, of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import {
  Contract01StudentProfileDto,
  mapAnnouncementDtoToStudent,
  mapAttendanceRecordToStudentNight,
  mapAttendanceStatus,
  mapContract01ProfileToUi,
  mapMessFeedbackDtoToRecord,
  mapMessInvoiceDtoToStudentInvoice,
  mapMessInvoicesToStudentOverview,
  mapMessMenuDtoToOverview,
  mapStudentRoomDtoToUi,
  toContractComplaintCategory,
  toContractMaintenanceCategory,
  toContractPaymentChannel,
  toContractVehicleType,
  toPktIsoTimestamp,
} from '../mappers/contract-mappers';
import {
  mapClearanceDtoToStudentRecord,
  mapComplaintDtoToStudentRecord,
  mapFreezeDtoToStudentRecord,
  mapLeaveDtoToStudentRecord,
  mapMaintenanceDtoToStudentRecord,
  mapProfileCorrectionDtoToStudentRecord,
  mapRequestListByType,
  mapStudentDashboardDto,
  mapVehicleDtoToStudentRecord,
  mapVisitorDtoToStudentRecord,
} from '../mappers/portal-response-mappers';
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
  StudentHostelGeofence,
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

/**
 * Centralized API-ready service for all Student Portal operations aligned to Contracts 01–09.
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
  async getDashboardOverview(): Promise<StudentServiceResult<StudentDashboardOverview>> {
    const res = await this.runGet<Record<string, unknown>>('dashboard/student');
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentDashboardOverview>;
    }
    return { ...res, data: mapStudentDashboardDto(res.data) };
  }

  // Contract 02: GET /api/v1/students/me/room
  async getMyRoom(): Promise<StudentServiceResult<StudentRoomDetails>> {
    const res = await this.runGet<Record<string, unknown>>('students/me/room');
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentRoomDetails>;
    }
    return { ...res, data: mapStudentRoomDtoToUi(res.data) };
  }

  // Contract 09: POST /api/v1/profile-corrections
  async submitProfileCorrection(
    payload: CreateProfileCorrectionPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    if (payload.fieldKey === 'cmsId' || payload.fieldKey === 'cms_id') {
      return {
        ok: false,
        data: null,
        error: 'CMS ID is immutable and cannot be modified.',
        isPreviewUnavailable: false,
      };
    }
    const res = await this.runPost<
      Record<string, unknown>,
      {
        fieldKey: string;
        requestedValue: string;
        reason: string;
        attachmentUrls: readonly string[];
      }
    >('profile-corrections', {
      fieldKey: payload.fieldKey,
      requestedValue: payload.requestedValue.trim(),
      reason: payload.reason.trim(),
      attachmentUrls: [],
    });
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentRequestRecord>;
    }
    return { ...res, data: mapProfileCorrectionDtoToStudentRecord(res.data) };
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

  // Contract 03: GET /api/v1/hostels/:hostelId/geofence (Student own hostel only)
  async getAssignedHostelGeofence(): Promise<StudentServiceResult<StudentHostelGeofence | null>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<StudentHostelGeofence | null>();
    }
    const hostelId = this.auth.currentUser()?.assignedHostelId;
    if (!hostelId) {
      return {
        ok: true,
        data: null,
        error: null,
        isPreviewUnavailable: false,
      };
    }
    const res = await this.runGet<Record<string, unknown>>(
      `hostels/${encodeURIComponent(hostelId)}/geofence`,
    );
    if (!res.ok || !res.data) {
      return {
        ok: true,
        data: null,
        error: null,
        isPreviewUnavailable: false,
      };
    }
    const boundary = res.data['boundary'] as { type?: string; coordinates?: unknown } | undefined;
    if (boundary?.type !== 'Polygon' || !Array.isArray(boundary.coordinates)) {
      return {
        ok: true,
        data: null,
        error: null,
        isPreviewUnavailable: false,
      };
    }
    return {
      ok: true,
      data: {
        hostelId: String(res.data['hostelId'] ?? hostelId),
        hostelName: String(res.data['hostelName'] ?? 'Assigned Hostel'),
        hostelCode: String(res.data['hostelCode'] ?? ''),
        isActive: Boolean(res.data['isActive'] ?? true),
        coordinates: boundary.coordinates as readonly (readonly (readonly [number, number])[])[],
      },
      error: null,
      isPreviewUnavailable: false,
    };
  }

  // Contract 03: POST /api/v1/attendance/gps
  async submitAttendanceGps(
    payload: SubmitAttendanceGpsPayload,
  ): Promise<StudentServiceResult<StudentNightAttendance>> {
    const res = await this.runPost<
      Record<string, unknown>,
      { latitude: number; longitude: number; accuracyMeters: number }
    >('attendance/gps', {
      latitude: payload.latitude,
      longitude: payload.longitude,
      accuracyMeters: payload.accuracyMeters,
    });
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentNightAttendance>;
    }
    return {
      ...res,
      data: mapAttendanceRecordToStudentNight(res.data, payload.attemptNumber),
    };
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
    return { ...res, data: mapMessInvoicesToStudentOverview(res.data) };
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
  async submitPaymentReference(
    payload: SubmitPaymentReferencePayload,
  ): Promise<StudentServiceResult<MessInvoice>> {
    const res = await this.runPost<
      Record<string, unknown>,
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
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<MessInvoice>;
    }
    return { ...res, data: mapMessInvoiceDtoToStudentInvoice(res.data) };
  }

  // Contract 05: GET /api/v1/mess/menu + GET /api/v1/mess/feedback/me
  async getMessMenu(): Promise<StudentServiceResult<MessMenuOverview>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<MessMenuOverview>();
    }
    const [menuRes, feedbackRes] = await Promise.all([
      this.runGet<Record<string, unknown>>('mess/menu'),
      this.runGet<readonly Record<string, unknown>[]>('mess/feedback/me'),
    ]);
    if (!menuRes.ok || !menuRes.data) {
      return menuRes as unknown as StudentServiceResult<MessMenuOverview>;
    }
    const feedbackList = feedbackRes.ok && Array.isArray(feedbackRes.data) ? feedbackRes.data : [];
    return {
      ...menuRes,
      data: mapMessMenuDtoToOverview(menuRes.data, feedbackList),
    };
  }

  // Contract 05: POST /api/v1/mess/feedback
  async submitMealFeedback(
    payload: CreateMealFeedbackPayload,
  ): Promise<StudentServiceResult<MealFeedbackRecord>> {
    const res = await this.runPost<
      Record<string, unknown>,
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
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<MealFeedbackRecord>;
    }
    return { ...res, data: mapMessFeedbackDtoToRecord(res.data) };
  }

  // -------------------------------------------------------------------------
  // Announcements (Contract 07)
  // -------------------------------------------------------------------------

  // Contract 07: GET /api/v1/announcements
  async getAnnouncements(): Promise<StudentServiceResult<readonly StudentAnnouncement[]>> {
    const res = await this.runGet<readonly Record<string, unknown>[]>('announcements');
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<readonly StudentAnnouncement[]>;
    }
    return { ...res, data: res.data.map(mapAnnouncementDtoToStudent) };
  }

  // Contract 07 tracks read state only on `/notifications/:id/read`; announcements have no per-announcement read endpoint.
  markAnnouncementRead(_announcementId: string): Promise<StudentServiceResult<null>> {
    if (this.isPreviewModeOnly()) {
      return Promise.resolve(this.previewBlocked<null>());
    }
    return Promise.resolve({
      ok: true,
      data: null,
      error: null,
      isPreviewUnavailable: false,
    });
  }

  // -------------------------------------------------------------------------
  // Student Requests (Contracts 04, 06, 07, 08, 09)
  // -------------------------------------------------------------------------

  async getMyRequests(
    type?: StudentRequestType,
  ): Promise<StudentServiceResult<readonly StudentRequestRecord[]>> {
    const endpointMap: Record<StudentRequestType, string> = {
      leave: 'leaves/me',
      visitor: 'visitors/me',
      vehicle: 'vehicles/me',
      maintenance: 'maintenance/me',
      complaint: 'complaints/me',
      freeze: 'semester-freezes/me',
      clearance: 'clearance/me',
      correction: 'profile-corrections/me',
    };
    if (type && endpointMap[type]) {
      const res = await this.runGet<readonly Record<string, unknown>[]>(endpointMap[type]);
      if (!res.ok || !res.data) {
        return res as unknown as StudentServiceResult<readonly StudentRequestRecord[]>;
      }
      return { ...res, data: mapRequestListByType(type, res.data) };
    }
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<readonly StudentRequestRecord[]>();
    }
    const entries = Object.entries(endpointMap) as [StudentRequestType, string][];
    const results = await Promise.all(
      entries.map(async ([reqType, ep]) => {
        const res = await this.runGet<readonly Record<string, unknown>[]>(ep);
        if (!res.ok || !Array.isArray(res.data)) {
          return res as unknown as StudentServiceResult<readonly StudentRequestRecord[]>;
        }
        return { ...res, data: mapRequestListByType(reqType, res.data) };
      }),
    );
    const combined = results.flatMap((r) => (r.ok && Array.isArray(r.data) ? r.data : []));
    const firstError = results.find((r) => !r.ok && !r.isPreviewUnavailable)?.error ?? null;
    if (combined.length === 0 && firstError) {
      return { ok: false, data: null, error: firstError, isPreviewUnavailable: false };
    }
    return { ok: true, data: combined, error: null, isPreviewUnavailable: false };
  }

  // Contract 04: POST /api/v1/leaves
  async submitLeaveRequest(
    payload: CreateLeaveRequestPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    const res = await this.runPost<
      Record<string, unknown>,
      {
        departureAt: string;
        expectedReturnAt: string;
        destination: string;
        reason: string;
        supportingDocumentUrl?: string;
      }
    >('leaves', {
      departureAt: toPktIsoTimestamp(payload.departureDate, '10:00:00'),
      expectedReturnAt: toPktIsoTimestamp(payload.returnDate, '18:00:00'),
      destination: payload.destination.trim(),
      reason: payload.reason.trim(),
    });
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentRequestRecord>;
    }
    return { ...res, data: mapLeaveDtoToStudentRecord(res.data) };
  }

  // Contract 04: POST /api/v1/leaves/:id/cancel
  async cancelLeaveRequest(
    payload: LeaveCancellationPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    const res = await this.runPost<Record<string, unknown>, { reason: string }>(
      `leaves/${encodeURIComponent(payload.requestId)}/cancel`,
      { reason: payload.reason.trim() },
    );
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentRequestRecord>;
    }
    return { ...res, data: mapLeaveDtoToStudentRecord(res.data) };
  }

  // Contract 04: POST /api/v1/leaves/:id/extensions
  async requestLeaveExtension(
    payload: LeaveExtensionPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    const res = await this.runPost<
      Record<string, unknown>,
      { requestedReturnAt: string; reason: string }
    >(`leaves/${encodeURIComponent(payload.requestId)}/extensions`, {
      requestedReturnAt: toPktIsoTimestamp(payload.newReturnDate, '18:00:00'),
      reason: payload.reason.trim(),
    });
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentRequestRecord>;
    }
    return { ...res, data: mapLeaveDtoToStudentRecord(res.data) };
  }

  // Contract 06: POST /api/v1/visitors (Decision P1: includes visitorCnic, visitorPhone, expectedArrivalTime)
  async submitVisitorRequest(
    payload: CreateVisitorRequestPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    const res = await this.runPost<Record<string, unknown>, CreateVisitorRequestPayload>(
      'visitors',
      {
        visitorName: payload.visitorName.trim(),
        visitorCnic: payload.visitorCnic.trim(),
        visitorPhone: payload.visitorPhone.trim(),
        relationship: payload.relationship.trim(),
        visitDate: payload.visitDate,
        expectedArrivalTime: payload.expectedArrivalTime,
        purpose: payload.purpose.trim(),
      },
    );
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentRequestRecord>;
    }
    return { ...res, data: mapVisitorDtoToStudentRecord(res.data) };
  }

  // Contract 06: POST /api/v1/vehicles
  async submitVehicleRequest(
    payload: CreateVehicleRequestPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    const res = await this.runPost<
      Record<string, unknown>,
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
      vehicleType: toContractVehicleType(payload.vehicleType),
      makeModel: payload.makeAndModel.trim(),
      colour: payload.colour.trim(),
      ownershipInfo: payload.ownershipInfo.trim(),
      engineNumber: payload.engineNumber?.trim() || undefined,
      chassisNumber: payload.chassisNumber?.trim() || undefined,
      drivingLicenceNumber: payload.drivingLicenceNumber?.trim() || undefined,
      parkingReason: payload.supportingInfo?.trim() || undefined,
      documentUrls: [],
    });
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentRequestRecord>;
    }
    return { ...res, data: mapVehicleDtoToStudentRecord(res.data) };
  }

  // Contract 06: POST /api/v1/maintenance
  async submitMaintenanceRequest(
    payload: CreateMaintenanceRequestPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    const res = await this.runPost<
      Record<string, unknown>,
      {
        category: string;
        locationDescription: string;
        description: string;
        photoUrls: readonly string[];
      }
    >('maintenance', {
      category: toContractMaintenanceCategory(payload.category),
      locationDescription: payload.location.trim(),
      description: payload.description.trim(),
      photoUrls: [],
    });
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentRequestRecord>;
    }
    return { ...res, data: mapMaintenanceDtoToStudentRecord(res.data) };
  }

  // Contract 06: POST /api/v1/maintenance/:id/confirm-resolution
  async confirmMaintenanceResolution(
    requestId: string,
    remarks?: string,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    const res = await this.runPost<Record<string, unknown>, { remarks?: string }>(
      `maintenance/${encodeURIComponent(requestId)}/confirm-resolution`,
      remarks?.trim() ? { remarks: remarks.trim() } : {},
    );
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentRequestRecord>;
    }
    return { ...res, data: mapMaintenanceDtoToStudentRecord(res.data) };
  }

  // Contract 06: POST /api/v1/maintenance/:id/reopen
  async reopenMaintenanceRequest(
    requestId: string,
    reason: string,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    const res = await this.runPost<Record<string, unknown>, { reason: string }>(
      `maintenance/${encodeURIComponent(requestId)}/reopen`,
      { reason: reason.trim() },
    );
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentRequestRecord>;
    }
    return { ...res, data: mapMaintenanceDtoToStudentRecord(res.data) };
  }

  // Contract 07: POST /api/v1/complaints (`ADMIN_GRIEVANCE` triggers confidentiality against Manager)
  async submitComplaintRequest(
    payload: CreateComplaintRequestPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    const category =
      payload.confidential || payload.route === 'manager'
        ? 'ADMIN_GRIEVANCE'
        : toContractComplaintCategory(payload.category);
    const res = await this.runPost<
      Record<string, unknown>,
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
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentRequestRecord>;
    }
    return { ...res, data: mapComplaintDtoToStudentRecord(res.data) };
  }

  // Contract 08: POST /api/v1/semester-freezes
  async submitFreezeRequest(
    payload: CreateFreezeRequestPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    const res = await this.runPost<
      Record<string, unknown>,
      {
        leavingDate: string;
        expectedRejoinDate: string;
        reason: string;
      }
    >('semester-freezes', {
      leavingDate: payload.leavingDate,
      expectedRejoinDate: payload.expectedRejoinDate,
      reason: payload.reason.trim(),
    });
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentRequestRecord>;
    }
    return { ...res, data: mapFreezeDtoToStudentRecord(res.data) };
  }

  // Contract 08: POST /api/v1/clearance
  async submitClearanceRequest(
    payload: CreateClearanceRequestPayload,
  ): Promise<StudentServiceResult<StudentRequestRecord>> {
    const res = await this.runPost<
      Record<string, unknown>,
      { plannedCheckoutDate: string; reason: string }
    >('clearance', {
      plannedCheckoutDate: payload.vacateDate,
      reason: payload.reason.trim(),
    });
    if (!res.ok || !res.data) {
      return res as unknown as StudentServiceResult<StudentRequestRecord>;
    }
    return { ...res, data: mapClearanceDtoToStudentRecord(res.data) };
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
