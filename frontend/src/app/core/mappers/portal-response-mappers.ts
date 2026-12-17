import {
  AdminAuditLogEntry,
  AdminClearanceRow,
  AdminComplaintRow,
  AdminDashboardOverview,
  AdminLeaveMonitoringRow,
  AdminReportKind,
  AdminReportResponse,
  AdminReportTableRow,
} from '../models/admin.models';
import {
  ManagerDashboardOverview,
  ManagerReportsOverview,
  ManagerRequestRecord,
  ReportBarMetric,
} from '../models/manager.models';
import {
  ClearanceCheckRecord,
  StudentDashboardOverview,
  StudentRequestRecord,
  StudentRequestType,
} from '../models/student.models';
import {
  formatContractEnumLabel,
  mapAnnouncementDtoToManaged,
  mapAnnouncementDtoToStudent,
  mapAttendanceStatus,
  mapResidencyStatus,
  parsePkrAmount,
} from './contract-mappers';

export interface ManagerRequestRecordWithMeta extends ManagerRequestRecord {
  readonly pendingExtensionId?: string | null;
}

function sliceIsoDate(value: string | null | undefined): string {
  if (!value) return '';
  return value.length >= 10 ? value.slice(0, 10) : value;
}

function asObj(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asArr(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function mapClearanceStageStatus(raw: unknown): ClearanceCheckRecord['status'] {
  switch (String(raw ?? '').toUpperCase()) {
    case 'CLEARED':
      return 'Approved';
    case 'HOLD':
      return 'Not cleared';
    default:
      return 'Pending';
  }
}

function mapDecisionStatus(raw: unknown): { label: string; isOpen: boolean } {
  const upper = String(raw ?? '').toUpperCase();
  if (upper === 'APPROVED') return { label: 'Approved', isOpen: false };
  if (upper === 'REJECTED') return { label: 'Rejected', isOpen: false };
  return { label: 'Pending', isOpen: true };
}

function buildStudentBanner(raw: Record<string, unknown>) {
  const stu = asObj(raw['student']);
  const hostel = asObj(raw['hostel']);
  return {
    studentId: String(stu['id'] ?? ''),
    fullName: String(stu['fullName'] ?? ''),
    cmsId: String(stu['cmsId'] ?? ''),
    hostelName: (hostel['name'] as string | null) ?? null,
    bedDisplay: stu['roomNumber'] ? `Room ${String(stu['roomNumber'])}` : null,
  };
}

// ---------------------------------------------------------------------------
// Leave & Out-Pass (Contract 04)
// ---------------------------------------------------------------------------

function resolveLeaveUiStatus(raw: Record<string, unknown>): { label: string; isOpen: boolean } {
  const status = String(raw['status'] ?? '').toUpperCase();
  const returnStatus = String(raw['returnStatus'] ?? '').toUpperCase();
  const cancelStatus = String(raw['cancellationStatus'] ?? '').toUpperCase();
  const extensions = asArr(raw['extensions']);
  const hasPendingExt = extensions.some(
    (ext) => String(ext['status'] ?? '').toUpperCase() === 'PENDING',
  );

  if (status === 'PENDING') return { label: 'Pending', isOpen: true };
  if (status === 'REJECTED') return { label: 'Rejected', isOpen: false };
  if (status === 'CANCELLED') return { label: 'Cancelled', isOpen: false };
  if (returnStatus === 'RETURNED') return { label: 'Returned', isOpen: false };
  if (cancelStatus === 'PENDING') return { label: 'Cancellation requested', isOpen: true };
  if (hasPendingExt) return { label: 'Extension requested', isOpen: true };
  if (raw['isOverdue'] === true) return { label: 'Overdue return', isOpen: true };
  return { label: 'On Leave', isOpen: true };
}

export function mapLeaveDtoToStudentRecord(raw: Record<string, unknown>): StudentRequestRecord {
  if ('type' in raw && 'fields' in raw && 'timeline' in raw) {
    return raw as unknown as StudentRequestRecord;
  }
  const { label, isOpen } = resolveLeaveUiStatus(raw);
  const dep = sliceIsoDate(String(raw['departureAt'] ?? ''));
  const expRet = sliceIsoDate(String(raw['expectedReturnAt'] ?? ''));
  const actRet = raw['actualReturnAt'] ? sliceIsoDate(String(raw['actualReturnAt'])) : null;
  const extensions = asArr(raw['extensions']);
  const latestExt = extensions.length > 0 ? extensions[extensions.length - 1] : null;
  const statusUpper = String(raw['status'] ?? '').toUpperCase();
  const returnStatusUpper = String(raw['returnStatus'] ?? '').toUpperCase();
  const cancelStatusUpper = String(raw['cancellationStatus'] ?? '').toUpperCase();
  const hasPendingExt = extensions.some(
    (e) => String(e['status'] ?? '').toUpperCase() === 'PENDING',
  );
  const messOff = asObj(raw['messOffSummary']);
  const depTs = Date.parse(String(raw['departureAt'] ?? ''));

  return {
    id: String(raw['id'] ?? ''),
    type: 'leave',
    summary: `${String(raw['destination'] ?? 'Out-pass')} (${dep} to ${actRet ?? expRet})`,
    status: label,
    isOpen,
    createdAt: String(raw['createdAt'] ?? ''),
    updatedAt: String(raw['updatedAt'] ?? ''),
    latestUpdateText: String(raw['managerRemarks'] ?? raw['reason'] ?? label),
    fields: [
      { label: 'Reference', value: String(raw['referenceCode'] ?? '—') },
      { label: 'Destination', value: String(raw['destination'] ?? '—') },
      { label: 'Departure', value: dep || '—' },
      { label: 'Expected return', value: expRet || '—' },
      {
        label: 'Eligible mess-off days',
        value: String(messOff['totalCappedEligibleDays'] ?? 0),
      },
    ],
    timeline: [
      {
        timestamp: String(raw['createdAt'] ?? ''),
        actor: String(asObj(raw['student'])['fullName'] ?? 'Student'),
        text: 'Submitted leave request',
        note: String(raw['reason'] ?? ''),
      },
      ...(raw['decidedAt']
        ? [
            {
              timestamp: String(raw['decidedAt']),
              actor: String(asObj(raw['decidedBy'])['fullName'] ?? 'Hostel Manager'),
              text: `Leave ${String(raw['status'] ?? '').toLowerCase()}`,
              note: (raw['managerRemarks'] as string | undefined) ?? undefined,
            },
          ]
        : []),
    ],
    leaveMeta: {
      departureDate: dep,
      returnDate: actRet ?? expRet,
      canCancelImmediately: statusUpper === 'PENDING',
      canRequestCancellation:
        statusUpper === 'APPROVED' &&
        returnStatusUpper === 'AWAITING_RETURN' &&
        cancelStatusUpper === 'NONE' &&
        (Number.isNaN(depTs) ? true : Date.now() < depTs),
      canRequestExtension:
        statusUpper === 'APPROVED' && returnStatusUpper === 'AWAITING_RETURN' && !hasPendingExt,
      canReportEarlyReturn: false,
      extension: latestExt
        ? {
            newReturnDate: sliceIsoDate(String(latestExt['requestedReturnAt'] ?? '')),
            status:
              String(latestExt['status'] ?? '').toUpperCase() === 'APPROVED'
                ? 'Approved'
                : String(latestExt['status'] ?? '').toUpperCase() === 'REJECTED'
                  ? 'Rejected'
                  : 'Pending',
            reason: (latestExt['reason'] as string | null) ?? null,
          }
        : null,
      earlyReturn: actRet
        ? { reportedDate: actRet, note: (raw['returnRemarks'] as string | null) ?? null }
        : null,
    },
  };
}

export function mapLeaveDtoToManagerRecord(raw: Record<string, unknown>): ManagerRequestRecordWithMeta {
  if ('type' in raw && 'student' in raw && 'fields' in raw) {
    return raw as unknown as ManagerRequestRecordWithMeta;
  }
  const base = mapLeaveDtoToStudentRecord(raw);
  const extensions = asArr(raw['extensions']);
  const pendingExt = extensions.find(
    (e) => String(e['status'] ?? '').toUpperCase() === 'PENDING',
  );
  return {
    ...base,
    student: buildStudentBanner(raw),
    pendingExtensionId: pendingExt ? String(pendingExt['id'] ?? '') : null,
    extraMeta: {
      departureDate: base.leaveMeta?.departureDate,
      returnDate: base.leaveMeta?.returnDate,
      earlyReturnReported: String(raw['returnStatus'] ?? '').toUpperCase() === 'RETURNED',
      earlyReturnDate: raw['actualReturnAt'] ? sliceIsoDate(String(raw['actualReturnAt'])) : null,
    },
  };
}

export function mapLeaveDtoToAdminRow(raw: Record<string, unknown>): AdminLeaveMonitoringRow {
  const mgr = mapLeaveDtoToManagerRecord(raw);
  const hostel = asObj(raw['hostel']);
  const messOff = asObj(raw['messOffSummary']);
  return {
    ...mgr,
    hostelId: String(hostel['id'] ?? ''),
    hostelName: String(hostel['name'] ?? ''),
    authoritativeMessOffDays: Number(messOff['totalCappedEligibleDays'] ?? 0),
    hasExtension: asArr(raw['extensions']).length > 0,
    hasEarlyReturn: Boolean(raw['actualReturnAt']),
  };
}

// ---------------------------------------------------------------------------
// Visitors, Vehicles, Maintenance, Complaints, Freezes, Clearance
// ---------------------------------------------------------------------------

export function mapVisitorDtoToStudentRecord(raw: Record<string, unknown>): StudentRequestRecord {
  if ('type' in raw && 'fields' in raw && 'timeline' in raw) {
    return raw as unknown as StudentRequestRecord;
  }
  const { label, isOpen } = mapDecisionStatus(raw['status']);
  return {
    id: String(raw['id'] ?? ''),
    type: 'visitor',
    summary: `${String(raw['visitorName'] ?? 'Visitor')} (${String(raw['relationship'] ?? '')})`,
    status: label,
    isOpen,
    createdAt: String(raw['createdAt'] ?? ''),
    updatedAt: String(raw['updatedAt'] ?? ''),
    latestUpdateText: String(raw['managerRemarks'] ?? raw['purpose'] ?? label),
    fields: [
      { label: 'Reference', value: String(raw['referenceCode'] ?? '—') },
      { label: 'Scope', value: 'NUST Campus Entry Only' },
      { label: 'Visit date', value: String(raw['visitDate'] ?? '—') },
      { label: 'Arrival time', value: String(raw['expectedArrivalTime'] ?? '—') },
      { label: 'CNIC', value: String(raw['visitorCnic'] ?? '—') },
      { label: 'Phone', value: String(raw['visitorPhone'] ?? '—') },
    ],
    timeline: [
      {
        timestamp: String(raw['createdAt'] ?? ''),
        actor: String(asObj(raw['student'])['fullName'] ?? 'Student'),
        text: 'Submitted visitor campus entry request',
        note: String(raw['purpose'] ?? ''),
      },
    ],
  };
}

export function mapVisitorDtoToManagerRecord(raw: Record<string, unknown>): ManagerRequestRecord {
  if ('type' in raw && 'student' in raw && 'fields' in raw) {
    return raw as unknown as ManagerRequestRecord;
  }
  const base = mapVisitorDtoToStudentRecord(raw);
  return {
    ...base,
    student: buildStudentBanner(raw),
    extraMeta: { visitDate: String(raw['visitDate'] ?? '') },
  };
}

export function mapVehicleDtoToStudentRecord(raw: Record<string, unknown>): StudentRequestRecord {
  if ('type' in raw && 'fields' in raw && 'timeline' in raw) {
    return raw as unknown as StudentRequestRecord;
  }
  const { label, isOpen } = mapDecisionStatus(raw['status']);
  return {
    id: String(raw['id'] ?? ''),
    type: 'vehicle',
    summary: `${formatContractEnumLabel(String(raw['vehicleType'] ?? ''))} · ${String(raw['registrationNumber'] ?? '')}`,
    status: label,
    isOpen,
    createdAt: String(raw['createdAt'] ?? ''),
    updatedAt: String(raw['updatedAt'] ?? ''),
    latestUpdateText: String(raw['managerRemarks'] ?? raw['ownershipInfo'] ?? label),
    fields: [
      { label: 'Reference', value: String(raw['referenceCode'] ?? '—') },
      { label: 'Registration', value: String(raw['registrationNumber'] ?? '—') },
      { label: 'Make & model', value: String(raw['makeModel'] ?? '—') },
      { label: 'Colour', value: String(raw['colour'] ?? '—') },
      { label: 'Ownership', value: String(raw['ownershipInfo'] ?? '—') },
    ],
    timeline: [
      {
        timestamp: String(raw['createdAt'] ?? ''),
        actor: String(asObj(raw['student'])['fullName'] ?? 'Student'),
        text: 'Submitted vehicle registration request',
      },
    ],
  };
}

export function mapVehicleDtoToManagerRecord(raw: Record<string, unknown>): ManagerRequestRecord {
  if ('type' in raw && 'student' in raw && 'fields' in raw) {
    return raw as unknown as ManagerRequestRecord;
  }
  return {
    ...mapVehicleDtoToStudentRecord(raw),
    student: buildStudentBanner(raw),
  };
}

function mapMaintenanceStatusLabel(rawStatus: unknown): { label: string; isOpen: boolean } {
  switch (String(rawStatus ?? '').toUpperCase()) {
    case 'ASSIGNED':
      return { label: 'Assigned', isOpen: true };
    case 'IN_PROGRESS':
      return { label: 'In Progress', isOpen: true };
    case 'COMPLETED':
      return { label: 'Completed', isOpen: false };
    default:
      return { label: 'Pending', isOpen: true };
  }
}

export function mapMaintenanceDtoToStudentRecord(raw: Record<string, unknown>): StudentRequestRecord {
  if ('type' in raw && 'fields' in raw && 'timeline' in raw) {
    return raw as unknown as StudentRequestRecord;
  }
  const { label, isOpen } = mapMaintenanceStatusLabel(raw['status']);
  const history = asArr(raw['history']);
  const rawDesc = String(raw['description'] ?? '').trim();
  const issueSnippet = rawDesc.length > 72 ? `${rawDesc.slice(0, 72)}…` : rawDesc || null;
  return {
    id: String(raw['id'] ?? ''),
    referenceCode: raw['referenceCode'] ? String(raw['referenceCode']) : null,
    issueSnippet,
    type: 'maintenance',
    summary: `${formatContractEnumLabel(String(raw['category'] ?? ''))} · ${String(raw['locationDescription'] ?? '')}`,
    status: label,
    isOpen,
    createdAt: String(raw['createdAt'] ?? ''),
    updatedAt: String(raw['updatedAt'] ?? ''),
    latestUpdateText: String(
      raw['completionRemarks'] ??
        (raw['assignedToName'] ? `Assigned to ${String(raw['assignedToName'])}` : raw['description'] ?? label),
    ),
    fields: [
      { label: 'Reference', value: String(raw['referenceCode'] ?? '—') },
      { label: 'Category', value: formatContractEnumLabel(String(raw['category'] ?? '')) },
      { label: 'Priority', value: formatContractEnumLabel(String(raw['priority'] ?? '')) },
      { label: 'Location', value: String(raw['locationDescription'] ?? '—') },
      ...(raw['assignedToName']
        ? [{ label: 'Assigned to', value: String(raw['assignedToName']) }]
        : []),
    ],
    timeline:
      history.length > 0
        ? history.map((h) => ({
            timestamp: String(h['createdAt'] ?? ''),
            actor: String(asObj(h['changedBy'])['fullName'] ?? 'Hostel Staff'),
            text: `Status changed to ${formatContractEnumLabel(String(h['newStatus'] ?? ''))}`,
            note: (h['remarks'] as string | undefined) ?? undefined,
          }))
        : [
            {
              timestamp: String(raw['createdAt'] ?? ''),
              actor: String(asObj(raw['student'])['fullName'] ?? 'Student'),
              text: 'Submitted maintenance request',
              note: String(raw['description'] ?? ''),
            },
          ],
  };
}

export function mapMaintenanceDtoToManagerRecord(raw: Record<string, unknown>): ManagerRequestRecord {
  if ('type' in raw && 'student' in raw && 'fields' in raw) {
    return raw as unknown as ManagerRequestRecord;
  }
  const base = mapMaintenanceDtoToStudentRecord(raw);
  return {
    ...base,
    student: buildStudentBanner(raw),
    extraMeta: {
      category: formatContractEnumLabel(String(raw['category'] ?? '')),
      assignee: (raw['assignedToName'] as string | null) ?? null,
    },
  };
}

function mapComplaintStatusLabel(rawStatus: unknown): { label: string; isOpen: boolean } {
  switch (String(rawStatus ?? '').toUpperCase()) {
    case 'UNDER_REVIEW':
      return { label: 'Under Review', isOpen: true };
    case 'RESOLVED':
      return { label: 'Resolved', isOpen: false };
    case 'DISMISSED':
      return { label: 'Closed', isOpen: false };
    default:
      return { label: 'Submitted', isOpen: true };
  }
}

export function mapComplaintDtoToStudentRecord(raw: Record<string, unknown>): StudentRequestRecord {
  if ('type' in raw && 'fields' in raw && 'timeline' in raw) {
    return raw as unknown as StudentRequestRecord;
  }
  const { label, isOpen } = mapComplaintStatusLabel(raw['status']);
  const confidential =
    raw['isConfidentialAgainstManager'] === true ||
    String(raw['category'] ?? '').toUpperCase() === 'ADMIN_GRIEVANCE';
  return {
    id: String(raw['id'] ?? ''),
    type: 'complaint',
    summary: String(raw['subject'] ?? ''),
    status: label,
    isOpen,
    createdAt: String(raw['createdAt'] ?? ''),
    updatedAt: String(raw['updatedAt'] ?? ''),
    latestUpdateText: String(raw['resolutionRemarks'] ?? raw['description'] ?? label),
    fields: [
      { label: 'Reference', value: String(raw['referenceCode'] ?? '—') },
      { label: 'Category', value: formatContractEnumLabel(String(raw['category'] ?? '')) },
      { label: 'Confidential', value: confidential ? 'Yes (System Admin only)' : 'No' },
    ],
    timeline: [
      {
        timestamp: String(raw['createdAt'] ?? ''),
        actor: String(asObj(raw['student'])['fullName'] ?? 'Student'),
        text: 'Submitted complaint',
        note: String(raw['description'] ?? ''),
      },
    ],
    complaintMeta: { confidential },
  };
}

export function mapComplaintDtoToManagerRecord(raw: Record<string, unknown>): ManagerRequestRecord {
  if ('type' in raw && 'student' in raw && 'fields' in raw) {
    return raw as unknown as ManagerRequestRecord;
  }
  const base = mapComplaintDtoToStudentRecord(raw);
  return {
    ...base,
    student: buildStudentBanner(raw),
    extraMeta: { category: formatContractEnumLabel(String(raw['category'] ?? '')) },
  };
}

export function mapComplaintOrMaintToAdminRow(
  raw: Record<string, unknown>,
  isMaintenance: boolean,
): AdminComplaintRow {
  if ('type' in raw && 'hostelName' in raw && 'fields' in raw) {
    return raw as unknown as AdminComplaintRow;
  }
  const base = isMaintenance
    ? mapMaintenanceDtoToManagerRecord(raw)
    : mapComplaintDtoToManagerRecord(raw);
  const hostel = asObj(raw['hostel']);
  return {
    ...base,
    hostelId: String(hostel['id'] ?? ''),
    hostelName: String(hostel['name'] ?? ''),
  };
}

function mapFreezeStatusLabel(rawStatus: unknown): { label: string; isOpen: boolean } {
  switch (String(rawStatus ?? '').toUpperCase()) {
    case 'FORWARDED_TO_DD_HOSTELS':
      return { label: 'Forwarded to DD Hostels', isOpen: true };
    case 'APPROVED':
      return { label: 'Approved', isOpen: false };
    case 'REJECTED':
      return { label: 'Rejected', isOpen: false };
    default:
      return { label: 'Submitted', isOpen: true };
  }
}

export function mapFreezeDtoToStudentRecord(raw: Record<string, unknown>): StudentRequestRecord {
  if ('type' in raw && 'fields' in raw && 'timeline' in raw) {
    return raw as unknown as StudentRequestRecord;
  }
  const { label, isOpen } = mapFreezeStatusLabel(raw['status']);
  const mgrRev = asObj(raw['managerReview']);
  const finalDec = asObj(raw['finalDecision']);
  return {
    id: String(raw['id'] ?? ''),
    type: 'freeze',
    summary: `Semester freeze (${String(raw['leavingDate'] ?? '')} -> ${String(raw['expectedRejoinDate'] ?? '')})`,
    status: label,
    isOpen,
    createdAt: String(raw['createdAt'] ?? ''),
    updatedAt: String(raw['updatedAt'] ?? ''),
    latestUpdateText: String(
      finalDec['remarks'] ?? mgrRev['remarks'] ?? raw['reason'] ?? label,
    ),
    fields: [
      { label: 'Reference', value: String(raw['referenceCode'] ?? '—') },
      { label: 'Leaving date', value: String(raw['leavingDate'] ?? '—') },
      { label: 'Expected rejoin', value: String(raw['expectedRejoinDate'] ?? '—') },
    ],
    timeline: [
      {
        timestamp: String(raw['createdAt'] ?? ''),
        actor: String(asObj(raw['student'])['fullName'] ?? 'Student'),
        text: 'Submitted semester freeze application',
        note: String(raw['reason'] ?? ''),
      },
    ],
  };
}

export function mapFreezeDtoToManagerRecord(raw: Record<string, unknown>): ManagerRequestRecord {
  if ('type' in raw && 'student' in raw && 'fields' in raw) {
    return raw as unknown as ManagerRequestRecord;
  }
  return {
    ...mapFreezeDtoToStudentRecord(raw),
    student: buildStudentBanner(raw),
  };
}

function buildClearanceChecks(raw: Record<string, unknown>): readonly ClearanceCheckRecord[] {
  const hostelStage = asObj(raw['hostelStage']);
  const messStage = asObj(raw['messStage']);
  const feeStage = asObj(raw['feeStage']);
  return [
    {
      department: 'Hostel Manager',
      label: 'Hostel room & keys check',
      status: mapClearanceStageStatus(hostelStage['stageStatus']),
      decidedBy: (asObj(hostelStage['verifiedBy'])['fullName'] as string | null) ?? null,
      decidedAt: (hostelStage['verifiedAt'] as string | null) ?? null,
      note: (hostelStage['remarks'] as string | null) ?? null,
    },
    {
      department: 'Mess Department',
      label: 'Mess dues clearance',
      status: mapClearanceStageStatus(messStage['stageStatus']),
      decidedBy:
        (messStage['authorizedByName'] as string | null) ??
        (asObj(messStage['verifiedBy'])['fullName'] as string | null) ??
        null,
      decidedAt: (messStage['verifiedAt'] as string | null) ?? null,
      note: (messStage['remarks'] as string | null) ?? null,
    },
    {
      department: 'Accounts Department',
      label: 'Accounts & security refund',
      status: mapClearanceStageStatus(feeStage['stageStatus']),
      decidedBy:
        (feeStage['authorizedByName'] as string | null) ??
        (asObj(feeStage['verifiedBy'])['fullName'] as string | null) ??
        null,
      decidedAt: (feeStage['verifiedAt'] as string | null) ?? null,
      note: (feeStage['remarks'] as string | null) ?? null,
    },
  ];
}

export function mapClearanceDtoToStudentRecord(raw: Record<string, unknown>): StudentRequestRecord {
  if ('type' in raw && 'fields' in raw && 'timeline' in raw) {
    return raw as unknown as StudentRequestRecord;
  }
  const statusUpper = String(raw['status'] ?? '').toUpperCase();
  const label =
    statusUpper === 'FULLY_CLEARED'
      ? 'Completed'
      : statusUpper === 'REJECTED'
        ? 'Not cleared'
        : 'Awaiting checks';
  const isOpen = statusUpper !== 'FULLY_CLEARED' && statusUpper !== 'REJECTED';
  const checks = buildClearanceChecks(raw);
  return {
    id: String(raw['id'] ?? ''),
    type: 'clearance',
    summary: `Checkout ${String(raw['plannedCheckoutDate'] ?? '')}`,
    status: label,
    isOpen,
    createdAt: String(raw['createdAt'] ?? ''),
    updatedAt: String(raw['updatedAt'] ?? ''),
    latestUpdateText: formatContractEnumLabel(statusUpper),
    fields: [
      { label: 'Reference', value: String(raw['referenceCode'] ?? '—') },
      { label: 'Planned checkout', value: String(raw['plannedCheckoutDate'] ?? '—') },
    ],
    timeline: [
      {
        timestamp: String(raw['createdAt'] ?? ''),
        actor: String(asObj(raw['student'])['fullName'] ?? 'Student'),
        text: 'Submitted hostel clearance request',
        note: String(raw['reason'] ?? ''),
      },
    ],
    clearanceMeta: {
      vacateDate: String(raw['plannedCheckoutDate'] ?? ''),
      reason: String(raw['reason'] ?? ''),
      certificateReference:
        statusUpper === 'FULLY_CLEARED' ? String(raw['referenceCode'] ?? '') : null,
      checks,
    },
  };
}

export function mapClearanceDtoToManagerRecord(raw: Record<string, unknown>): ManagerRequestRecord {
  if ('type' in raw && 'student' in raw && 'fields' in raw) {
    return raw as unknown as ManagerRequestRecord;
  }
  const base = mapClearanceDtoToStudentRecord(raw);
  return {
    ...base,
    student: buildStudentBanner(raw),
    extraMeta: { clearanceChecks: base.clearanceMeta?.checks ?? [] },
  };
}

export function mapClearanceDtoToAdminRow(raw: Record<string, unknown>): AdminClearanceRow {
  if ('type' in raw && 'hostelName' in raw && 'daysOpen' in raw) {
    return raw as unknown as AdminClearanceRow;
  }
  const mgr = mapClearanceDtoToManagerRecord(raw);
  const hostel = asObj(raw['hostel']);
  const createdMs = Date.parse(mgr.createdAt);
  const daysOpen = Number.isNaN(createdMs)
    ? 0
    : Math.max(0, Math.floor((Date.now() - createdMs) / 86_400_000));
  return {
    ...mgr,
    hostelId: String(hostel['id'] ?? ''),
    hostelName: String(hostel['name'] ?? ''),
    daysOpen,
    delayed: mgr.isOpen && daysOpen > 7,
  };
}

export function mapRequestListByType(
  type: StudentRequestType,
  rawList: readonly Record<string, unknown>[],
): readonly StudentRequestRecord[] {
  switch (type) {
    case 'leave':
      return rawList.map(mapLeaveDtoToStudentRecord);
    case 'visitor':
      return rawList.map(mapVisitorDtoToStudentRecord);
    case 'vehicle':
      return rawList.map(mapVehicleDtoToStudentRecord);
    case 'maintenance':
      return rawList.map(mapMaintenanceDtoToStudentRecord);
    case 'complaint':
      return rawList.map(mapComplaintDtoToStudentRecord);
    case 'freeze':
      return rawList.map(mapFreezeDtoToStudentRecord);
    case 'clearance':
      return rawList.map(mapClearanceDtoToStudentRecord);
    case 'correction':
      return rawList.map(mapProfileCorrectionDtoToStudentRecord);
    default:
      return [];
  }
}

export function mapManagerRequestListByType(
  type: StudentRequestType,
  rawList: readonly Record<string, unknown>[],
): readonly ManagerRequestRecordWithMeta[] {
  switch (type) {
    case 'leave':
      return rawList.map(mapLeaveDtoToManagerRecord);
    case 'visitor':
      return rawList.map(mapVisitorDtoToManagerRecord);
    case 'vehicle':
      return rawList.map(mapVehicleDtoToManagerRecord);
    case 'maintenance':
      return rawList.map(mapMaintenanceDtoToManagerRecord);
    case 'complaint':
      return rawList.map(mapComplaintDtoToManagerRecord);
    case 'freeze':
      return rawList.map(mapFreezeDtoToManagerRecord);
    case 'clearance':
      return rawList.map(mapClearanceDtoToManagerRecord);
    case 'correction':
      return rawList.map(mapProfileCorrectionDtoToManagerRecord);
    default:
      return [];
  }
}

// ---------------------------------------------------------------------------
// Profile Corrections (Contract 09)
// ---------------------------------------------------------------------------

export function mapProfileCorrectionDtoToStudentRecord(
  raw: Record<string, unknown>,
): StudentRequestRecord {
  if ('type' in raw && 'correctionMeta' in raw && 'timeline' in raw) {
    return raw as unknown as StudentRequestRecord;
  }
  const { label, isOpen } = mapDecisionStatus(raw['status']);
  const categoryUpper = String(raw['fieldCategory'] ?? '').toUpperCase();
  const isSensitive = categoryUpper === 'SENSITIVE';
  const assignedReviewer = isSensitive ? 'System Admin' : 'Hostel Manager';
  const fieldLabel = String(raw['fieldLabel'] ?? raw['fieldKey'] ?? 'Profile field');
  const reviewedBy = raw['reviewedBy'] ? asObj(raw['reviewedBy']) : null;
  const remarks = raw['reviewRemarks'] ? String(raw['reviewRemarks']) : null;

  return {
    id: String(raw['id'] ?? ''),
    type: 'correction',
    summary: `${fieldLabel} -> ${String(raw['requestedValue'] ?? '')}`,
    status: label,
    isOpen,
    createdAt: String(raw['createdAt'] ?? ''),
    updatedAt: String(raw['updatedAt'] ?? ''),
    latestUpdateText: remarks ?? String(raw['reason'] ?? label),
    fields: [
      { label: 'Reference', value: String(raw['referenceCode'] ?? '—') },
      { label: 'Field', value: fieldLabel },
      { label: 'Category', value: isSensitive ? 'Sensitive' : 'Ordinary' },
      { label: 'Current value', value: String(raw['currentValue'] ?? '—') },
      { label: 'Requested value', value: String(raw['requestedValue'] ?? '—') },
      { label: 'Reason', value: String(raw['reason'] ?? '—') },
    ],
    timeline: [
      {
        timestamp: String(raw['createdAt'] ?? ''),
        actor: 'Student',
        text: `Requested update to ${fieldLabel} (routed to ${assignedReviewer})`,
      },
      ...(raw['reviewedAt']
        ? [
            {
              timestamp: String(raw['reviewedAt']),
              actor: reviewedBy ? String(reviewedBy['fullName'] ?? assignedReviewer) : assignedReviewer,
              text: label,
              note: remarks ?? undefined,
            },
          ]
        : []),
    ],
    correctionMeta: {
      fieldLabel,
      correctionCategory: isSensitive ? 'sensitive' : 'ordinary',
      assignedReviewer,
      requestedValue: String(raw['requestedValue'] ?? ''),
      reviewerRemarks: remarks,
    },
  };
}

export function mapProfileCorrectionDtoToManagerRecord(
  raw: Record<string, unknown>,
): ManagerRequestRecordWithMeta {
  if ('student' in raw && 'correctionMeta' in raw && 'timeline' in raw) {
    return raw as unknown as ManagerRequestRecordWithMeta;
  }
  const stu = mapProfileCorrectionDtoToStudentRecord(raw);
  return {
    ...stu,
    student: buildStudentBanner(raw),
  };
}

// ---------------------------------------------------------------------------
// Dashboards & Reports (Contract 08)
// ---------------------------------------------------------------------------

function mapUnifiedModuleToType(rawModule: unknown): StudentRequestType {
  switch (String(rawModule ?? '').toUpperCase()) {
    case 'LEAVE':
      return 'leave';
    case 'VISITOR':
      return 'visitor';
    case 'VEHICLE':
      return 'vehicle';
    case 'MAINTENANCE':
      return 'maintenance';
    case 'COMPLAINT':
      return 'complaint';
    case 'SEMESTER_FREEZE':
      return 'freeze';
    case 'CLEARANCE':
      return 'clearance';
    default:
      return 'leave';
  }
}

export function mapStudentDashboardDto(raw: Record<string, unknown>): StudentDashboardOverview {
  if ('openRequests' in raw && 'importantAnnouncements' in raw) {
    return raw as unknown as StudentDashboardOverview;
  }
  const prof = asObj(raw['profile']);
  const hostel = prof['hostel'] ? asObj(prof['hostel']) : null;
  const room = prof['currentRoom'] ? asObj(prof['currentRoom']) : null;
  const att = asObj(raw['attendanceToday']);
  const mess = asObj(raw['messBilling']);
  const curInv = mess['currentInvoice'] ? asObj(mess['currentInvoice']) : null;
  const myReq = asObj(raw['myRequests']);
  const recentReq = asArr(myReq['recentRequests']);
  const announcements = asArr(raw['activeAnnouncements']);

  const attemptsUsed = Number(att['attemptsUsed'] ?? 0);
  const attemptsRemaining = Number(att['attemptsRemaining'] ?? 3);
  const maxAttempts = Math.max(1, attemptsUsed + attemptsRemaining);

  return {
    profile: {
      id: String(prof['studentId'] ?? ''),
      cmsId: String(prof['cmsId'] ?? ''),
      fullName: String(prof['fullName'] ?? ''),
      residencyStatus: mapResidencyStatus(String(prof['residencyStatus'] ?? '')),
      assignedHostelId: hostel ? String(hostel['id'] ?? '') : null,
      assignedHostelName: hostel ? String(hostel['name'] ?? '') : null,
      floor: room && room['floorNumber'] != null ? `Floor ${String(room['floorNumber'])}` : null,
      roomNumber: room ? String(room['roomNumber'] ?? '') : null,
      bedLabel: room ? String(room['bedLabel'] ?? '') : null,
    },
    attendance: {
      hostelAssigned: Boolean(hostel),
      roomAllocated: Boolean(room),
      hostelName: hostel ? String(hostel['name'] ?? '') : null,
      session: {
        state: att['isWindowOpen'] ? 'inprogress' : 'completed',
        windowStartLabel: String(att['windowStartTime'] ?? '22:30'),
        windowEndLabel: String(att['windowEndTime'] ?? '23:30'),
        accuracyThresholdMeters: 50,
        maxAttemptsPerSubmission: maxAttempts,
        canSubmitNow: Boolean(att['isWindowOpen']) && !att['status'],
      },
      tonight: {
        date: String(att['attendanceDate'] ?? ''),
        status: mapAttendanceStatus((att['status'] as string | null) ?? null),
        needsReview: att['status'] == null && attemptsRemaining === 0,
        attemptsUsed,
        maxAttemptsPerSubmission: maxAttempts,
        attempts: [],
      },
      recentRecords: [],
    },
    currentInvoice: curInv
      ? {
          id: String(curInv['id'] ?? ''),
          period: String(curInv['billingMonth'] ?? ''),
          billingPeriodLabel: String(curInv['billingMonth'] ?? ''),
          issuedOn: '',
          dueOn: String(curInv['dueDate'] ?? ''),
          oneBillReference: String(curInv['challanNumber'] ?? ''),
          status:
            String(curInv['status'] ?? '').toUpperCase() === 'PAID'
              ? 'Paid'
              : String(curInv['status'] ?? '').toUpperCase() === 'PENDING_VERIFICATION'
                ? 'Pending Verification'
                : 'Unpaid',
          baseMessChargesPkr: parsePkrAmount(curInv['totalPayable'] as string),
          billedDays: 30,
          approvedMessOffDays: 0,
          messOffDeductionPkr: 0,
          fines: [],
          totalPayablePkr: parsePkrAmount(curInv['totalPayable'] as string),
          payment: null,
        }
      : null,
    openRequests: recentReq.map((item) => ({
      id: String(item['id'] ?? ''),
      type: mapUnifiedModuleToType(item['module']),
      summary: String(item['title'] ?? item['referenceCode'] ?? ''),
      status: formatContractEnumLabel(String(item['status'] ?? '')),
      isOpen: !['APPROVED', 'REJECTED', 'CANCELLED', 'COMPLETED', 'RESOLVED', 'FULLY_CLEARED'].includes(
        String(item['status'] ?? '').toUpperCase(),
      ),
      createdAt: String(item['createdAt'] ?? ''),
      updatedAt: String(item['createdAt'] ?? ''),
      latestUpdateText: String(item['referenceCode'] ?? ''),
      fields: [],
      timeline: [],
    })),
    importantAnnouncements: announcements.map(mapAnnouncementDtoToStudent),
  };
}

export function mapManagerDashboardDto(
  raw: Record<string, unknown>,
  announcementsRaw: readonly Record<string, unknown>[] = [],
): ManagerDashboardOverview {
  if ('kpis' in raw && 'actionQueue' in raw) {
    return raw as unknown as ManagerDashboardOverview;
  }
  const hostel = asObj(raw['hostel']);
  const occ = asObj(raw['occupancy']);
  const att = asObj(raw['attendanceToday']);
  const q = asObj(raw['pendingQueues']);

  const pendingActionsTotal =
    Number(q['leavesPending'] ?? 0) +
    Number(q['leaveCancellationsPending'] ?? 0) +
    Number(q['leaveExtensionsPending'] ?? 0) +
    Number(q['maintenancePending'] ?? 0) +
    Number(q['visitorsPending'] ?? 0) +
    Number(q['vehiclesPending'] ?? 0) +
    Number(q['routineComplaintsOpen'] ?? 0) +
    Number(q['semesterFreezesPendingReview'] ?? 0) +
    Number(q['clearancesPendingHostelStage'] ?? 0);

  const presentGps = Number(att['presentGps'] ?? 0);
  const presentManual = Number(att['presentManual'] ?? 0);
  const absent = Number(att['absent'] ?? 0);
  const onLeave = Number(att['onLeave'] ?? 0);
  const activeStudents = Number(occ['activeStudents'] ?? 0);
  const markedTotal = presentGps + presentManual + absent + onLeave;
  const notMarked = Math.max(0, activeStudents - markedTotal);

  const actionQueue = [
    {
      id: 'q-alloc',
      tone: 'warning' as const,
      title: `${Number(occ['pendingAllocationsCount'] ?? 0)} pending bed allocation(s)`,
      route: '/manager/allocations',
    },
    {
      id: 'q-leave',
      tone: 'info' as const,
      title: `${Number(q['leavesPending'] ?? 0)} leave approval(s), ${Number(q['overdueLeavesCount'] ?? 0)} overdue`,
      route: '/manager/leave',
    },
    {
      id: 'q-maint',
      tone: 'warning' as const,
      title: `${Number(q['maintenancePending'] ?? 0)} maintenance, ${Number(q['routineComplaintsOpen'] ?? 0)} routine complaints`,
      route: '/manager/maintenance',
    },
  ];

  return {
    kpis: {
      hostelId: String(hostel['id'] ?? ''),
      hostelName: String(hostel['name'] ?? 'Assigned Hostel'),
      totalStudents: Number(occ['totalStudents'] ?? 0),
      pendingAllocations: Number(occ['pendingAllocationsCount'] ?? 0),
      totalBeds: Number(occ['totalBeds'] ?? 0),
      occupiedBeds: Number(occ['occupiedBeds'] ?? 0),
      availableBeds: Number(occ['availableBeds'] ?? 0),
      occupancyPercent: Number(occ['occupancyRatePercentage'] ?? 0),
      pendingActionsTotal,
      overdueReturns: Number(q['overdueLeavesCount'] ?? 0),
      openOrdinaryComplaints: Number(q['routineComplaintsOpen'] ?? 0),
      openMaintenance: Number(q['maintenancePending'] ?? 0) + Number(q['maintenanceInProgress'] ?? 0),
      pendingVisitors: Number(q['visitorsPending'] ?? 0),
    },
    actionQueue,
    attendance: {
      session: {
        state: 'completed',
        windowStartLabel: '22:30',
        windowEndLabel: '23:30',
        accuracyThresholdMeters: 50,
        maxAttemptsPerSubmission: 3,
        canSubmitNow: false,
      },
      expected: activeStudents,
      presentTotal: presentGps + presentManual,
      gpsVerified: presentGps,
      manuallyVerified: presentManual,
      onLeave,
      absent,
      notMarked,
      needsReviewCount: Number(att['unresolvedExceptionsCount'] ?? 0),
      flaggedExceptionsCount: Number(att['unresolvedExceptionsCount'] ?? 0),
    },
    recentActivity: [],
    recentAnnouncements: announcementsRaw.map((a) => mapAnnouncementDtoToManaged(a, true)),
  };
}

export function mapAdminDashboardDto(
  raw: Record<string, unknown>,
  hostelsRaw: readonly Record<string, unknown>[] = [],
  announcementsRaw: readonly Record<string, unknown>[] = [],
): AdminDashboardOverview {
  if ('kpis' in raw && 'billingSummary' in raw) {
    return raw as unknown as AdminDashboardOverview;
  }
  const hostels = asObj(raw['hostels']);
  const students = asObj(raw['students']);
  const att = asObj(raw['attendanceToday']);
  const mess = asObj(raw['messBilling']);
  const queues = asObj(raw['adminActionQueues']);
  const logs = asArr(raw['recentAuditLogs']);

  const presentGps = Number(att['presentGps'] ?? 0);
  const presentManual = Number(att['presentManual'] ?? 0);
  const absent = Number(att['absent'] ?? 0);
  const onLeave = Number(att['onLeave'] ?? 0);
  const activeStudents = Number(students['active'] ?? 0);
  const notMarked = Math.max(0, activeStudents - (presentGps + presentManual + absent + onLeave));

  const collected = parsePkrAmount(mess['totalCollectedPkr'] as string);
  const outstanding = parsePkrAmount(mess['totalOutstandingPkr'] as string);
  const billed = collected + outstanding;

  const recentAuditEntries: AdminAuditLogEntry[] = logs.map((l) => ({
    id: String(l['id'] ?? ''),
    timestamp: String(l['createdAt'] ?? ''),
    actorName: String(l['actorRole'] ?? 'User'),
    actorRole: formatContractEnumLabel(String(l['actorRole'] ?? '')),
    action: formatContractEnumLabel(String(l['action'] ?? '')),
    recordRef: String(l['entityType'] ?? ''),
    result: 'Success',
    confidential: /confidential|grievance/i.test(String(l['action'] ?? '')),
  }));

  return {
    kpis: {
      totalStudents: Number(students['totalStudents'] ?? 0),
      pendingAllocations: Number(students['pendingAllocation'] ?? 0),
      activeHostels: Number(hostels['activeHostels'] ?? 0),
      totalHostels: Number(hostels['totalHostels'] ?? 0),
      totalBeds: Number(hostels['totalBeds'] ?? 0),
      occupiedBeds: Number(hostels['occupiedBeds'] ?? 0),
      availableBeds: Number(hostels['availableBeds'] ?? 0),
      occupancyPercent: Number(hostels['occupancyRatePercentage'] ?? 0),
      pendingOperationalRequests:
        Number(queues['confidentialGrievancesOpen'] ?? 0) +
        Number(queues['semesterFreezesForwardedToDD'] ?? 0) +
        Number(queues['clearancesPendingMessStage'] ?? 0) +
        Number(queues['clearancesPendingFeeStage'] ?? 0),
      overdueReturns: 0,
      paymentsAwaitingAccounts: Number(mess['pendingVerificationCount'] ?? 0),
    },
    attendance: {
      session: {
        state: 'completed',
        windowStartLabel: '22:30',
        windowEndLabel: '23:30',
        accuracyThresholdMeters: 50,
        maxAttemptsPerSubmission: 3,
        canSubmitNow: false,
      },
      expected: activeStudents,
      presentTotal: presentGps + presentManual,
      gpsVerified: presentGps,
      manuallyVerified: presentManual,
      onLeave,
      absent,
      notMarked,
      needsReviewCount: Number(att['unresolvedExceptionsCount'] ?? 0),
      flaggedExceptionsCount: Number(att['unresolvedExceptionsCount'] ?? 0),
    },
    attendanceContextLabel: `University-wide · ${String(att['attendanceDate'] ?? '')}`,
    alerts: [],
    billingSummary: {
      period: new Date().toISOString().slice(0, 7),
      invoiceCount:
        Number(mess['unpaidInvoicesCount'] ?? 0) +
        Number(mess['pendingVerificationCount'] ?? 0) +
        Number(mess['paidInvoicesCount'] ?? 0),
      billedTotalPkr: billed,
      collectedVerifiedPkr: collected,
      outstandingTotalPkr: outstanding,
      collectionRatePercent: billed > 0 ? Math.round((collected / billed) * 100) : 0,
    },
    availableBillingPeriods: [new Date().toISOString().slice(0, 7)],
    hostelPerformance: hostelsRaw.map((h) => {
      const occ = asObj(h['occupancy']);
      const totBeds = Number(occ['totalBeds'] ?? 0);
      const occBeds = Number(occ['occupiedBeds'] ?? 0);
      return {
        hostelId: String(h['id'] ?? ''),
        hostelName: String(h['name'] ?? ''),
        gender: String(h['genderType'] ?? '').toUpperCase() === 'FEMALE' ? 'Girls' : 'Boys',
        active: h['isActive'] !== false,
        occupancyPercent: totBeds > 0 ? Math.round((occBeds / totBeds) * 100) : 0,
        attendanceRatePercent: 0,
        openRequests: Number(occ['pendingAllocationsCount'] ?? 0),
        overdueReturns: 0,
      };
    }),
    recentAuditEntries,
    recentAnnouncements: announcementsRaw.map((a) => mapAnnouncementDtoToManaged(a, true)),
  };
}

export function mapManagerReportsDto(params: {
  hostelName: string;
  occupancy: Record<string, unknown> | null;
  attendance: Record<string, unknown> | null;
  messBilling: Record<string, unknown> | null;
  maintenance: Record<string, unknown> | null;
}): ManagerReportsOverview {
  const daily = asArr(params.attendance?.['dailyBreakdown']);
  const attendanceLast7Nights: ReportBarMetric[] = daily.slice(-7).map((d) => {
    const present = Number(d['presentGps'] ?? 0) + Number(d['presentManual'] ?? 0);
    const total = Math.max(1, Number(d['totalRecords'] ?? 0));
    return {
      label: String(d['attendanceDate'] ?? ''),
      value: present,
      max: total,
      displayValue: `${present}/${total}`,
      tone: 'success',
    };
  });

  const occHostels = asArr(params.occupancy?.['hostels']);
  const occTotals = asObj(params.occupancy?.['totals']);
  const occRow = occHostels[0] ?? occTotals;
  const totalBeds = Math.max(1, Number(occRow['totalBeds'] ?? 0));
  const occupancyByFloor: ReportBarMetric[] = [
    {
      label: 'Occupied beds',
      value: Number(occRow['occupiedBeds'] ?? 0),
      max: totalBeds,
      displayValue: `${Number(occRow['occupiedBeds'] ?? 0)} / ${Number(occRow['totalBeds'] ?? 0)}`,
      tone: 'blue',
    },
    {
      label: 'Available beds',
      value: Number(occRow['availableBeds'] ?? 0),
      max: totalBeds,
      displayValue: String(occRow['availableBeds'] ?? 0),
      tone: 'success',
    },
  ];

  const messCounts = asObj(params.messBilling?.['statusCounts']);
  const totalInv = Math.max(1, Number(params.messBilling?.['invoiceCount'] ?? 0));
  const leaveBreakdown: ReportBarMetric[] = [
    {
      label: 'Paid invoices',
      value: Number(messCounts['paid'] ?? 0),
      max: totalInv,
      displayValue: String(messCounts['paid'] ?? 0),
      tone: 'success',
    },
    {
      label: 'Pending verification',
      value: Number(messCounts['pendingVerification'] ?? 0),
      max: totalInv,
      displayValue: String(messCounts['pendingVerification'] ?? 0),
      tone: 'warning',
    },
    {
      label: 'Unpaid invoices',
      value: Number(messCounts['unpaid'] ?? 0),
      max: totalInv,
      displayValue: String(messCounts['unpaid'] ?? 0),
      tone: 'danger',
    },
  ];

  const byCat = asArr(params.maintenance?.['byCategory']);
  const maxMaint = Math.max(1, Number(params.maintenance?.['totalRequests'] ?? 0));
  const complaintsAndMaintenance: ReportBarMetric[] = byCat.map((c) => ({
    label: formatContractEnumLabel(String(c['category'] ?? '')),
    value: Number(c['count'] ?? 0),
    max: maxMaint,
    displayValue: `${Number(c['count'] ?? 0)} (${Number(c['completedCount'] ?? 0)} done)`,
    tone: 'blue',
  }));

  return {
    hostelName: params.hostelName,
    generatedDate: new Date().toISOString().slice(0, 10),
    attendanceLast7Nights,
    occupancyByFloor,
    occupancyCaption: `Occupancy: ${Number(occRow['occupancyRatePercentage'] ?? 0)}% · Pending allocations: ${Number(occRow['pendingAllocationsCount'] ?? 0)}`,
    leaveBreakdown,
    complaintsAndMaintenance,
    csvSummaryRows: [
      { metric: 'Total Beds', value: Number(occRow['totalBeds'] ?? 0) },
      { metric: 'Occupied Beds', value: Number(occRow['occupiedBeds'] ?? 0) },
      { metric: 'Occupancy %', value: Number(occRow['occupancyRatePercentage'] ?? 0) },
      { metric: 'Maintenance Requests', value: Number(params.maintenance?.['totalRequests'] ?? 0) },
      {
        metric: 'Mess Collected (PKR)',
        value: String(params.messBilling?.['totalCollectedPkr'] ?? '0.00'),
      },
      {
        metric: 'Mess Outstanding (PKR)',
        value: String(params.messBilling?.['totalOutstandingPkr'] ?? '0.00'),
      },
    ],
  };
}

export function mapAdminReportDto(
  kind: AdminReportKind,
  raw: Record<string, unknown>,
): AdminReportResponse {
  if ('columns' in raw && 'rows' in raw) {
    return raw as unknown as AdminReportResponse;
  }

  if (kind === 'occupancy') {
    const rows: AdminReportTableRow[] = asArr(raw['hostels']).map((h) => {
      const rate = Number(h['occupancyRatePercentage'] ?? 0);
      return {
        hostelId: String(h['hostelId'] ?? ''),
        hostelName: String(h['hostelName'] ?? ''),
        metrics: [
          Number(h['totalFloors'] ?? 0),
          Number(h['totalRooms'] ?? 0),
          Number(h['totalBeds'] ?? 0),
          Number(h['occupiedBeds'] ?? 0),
          `${rate}%`,
        ],
        barMetric: {
          label: 'Occupancy',
          value: rate,
          max: 100,
          displayValue: `${rate}%`,
          tone: rate > 90 ? 'warning' : 'blue',
        },
      };
    });
    return {
      kind,
      subtitle: 'Bed capacity and active occupancy across hostels.',
      columns: ['Floors', 'Rooms', 'Total Beds', 'Occupied', 'Occupancy'],
      rows,
    };
  }

  if (kind === 'attendance') {
    const summary = asObj(raw['summary']);
    const present = Number(summary['presentGps'] ?? 0) + Number(summary['presentManual'] ?? 0);
    const total = Math.max(1, Number(summary['totalRecords'] ?? 0));
    return {
      kind,
      subtitle: `Nightly attendance from ${String(raw['fromDate'] ?? '')} to ${String(raw['toDate'] ?? '')}.`,
      columns: ['GPS Present', 'Manual Present', 'Absent', 'On Leave', 'Exceptions'],
      rows: [
        {
          hostelId: String(raw['hostelId'] ?? 'all'),
          hostelName: raw['hostelId'] ? 'Selected Hostel' : 'All Hostels',
          metrics: [
            Number(summary['presentGps'] ?? 0),
            Number(summary['presentManual'] ?? 0),
            Number(summary['absent'] ?? 0),
            Number(summary['onLeave'] ?? 0),
            Number(summary['failedAttemptsCount'] ?? 0),
          ],
          barMetric: {
            label: 'Present',
            value: present,
            max: total,
            displayValue: `${present}/${Number(summary['totalRecords'] ?? 0)}`,
            tone: 'success',
          },
        },
      ],
    };
  }

  if (kind === 'finance') {
    const rows: AdminReportTableRow[] = asArr(raw['byHostel']).map((h) => {
      const collected = parsePkrAmount(h['totalCollectedPkr'] as string);
      const billed = Math.max(1, parsePkrAmount(h['totalBilledPkr'] as string));
      return {
        hostelId: String(h['hostelId'] ?? ''),
        hostelName: String(h['hostelName'] ?? ''),
        metrics: [
          Number(h['invoiceCount'] ?? 0),
          `PKR ${String(h['totalBilledPkr'] ?? '0.00')}`,
          `PKR ${String(h['totalCollectedPkr'] ?? '0.00')}`,
          `PKR ${String(h['totalOutstandingPkr'] ?? '0.00')}`,
        ],
        barMetric: {
          label: 'Collected',
          value: collected,
          max: billed,
          displayValue: `${Math.round((collected / billed) * 100)}%`,
          tone: 'success',
        },
      };
    });
    return {
      kind,
      subtitle: `Mess billing summary${raw['billingMonth'] ? ` for ${String(raw['billingMonth'])}` : ''}.`,
      columns: ['Invoices', 'Billed', 'Collected', 'Outstanding'],
      rows,
    };
  }

  if (kind === 'students') {
    const byHostel = asArr(raw['byHostel']);
    const totalAll = Math.max(1, Number(raw['totalStudents'] ?? 0));
    const rows: AdminReportTableRow[] = byHostel.map((h) => {
      const tot = Number(h['totalStudents'] ?? 0);
      const act = Number(h['activeStudents'] ?? 0);
      return {
        hostelId: String(h['hostelId'] ?? 'unassigned'),
        hostelName: String(h['hostelName'] ?? 'Unassigned'),
        metrics: [
          tot,
          act,
          Number(h['pendingAllocationCount'] ?? 0),
          Number(h['frozenCount'] ?? 0),
          Number(h['clearedCount'] ?? 0),
        ],
        barMetric: {
          label: String(h['hostelName'] ?? 'Students'),
          value: tot,
          max: totalAll,
          displayValue: `${tot} (${act} active)`,
          tone: 'blue',
        },
      };
    });
    return {
      kind,
      subtitle: `Student residency distribution across ${rows.length} group(s) (total ${Number(raw['totalStudents'] ?? 0)}).`,
      columns: ['Total', 'Active', 'Pending Alloc', 'Frozen', 'Cleared'],
      rows,
    };
  }

  if (kind === 'leave') {
    const byStatus = asObj(raw['byStatus']);
    const total = Math.max(1, Number(raw['totalRequests'] ?? 0));
    const approved = Number(byStatus['APPROVED'] ?? 0);
    return {
      kind,
      subtitle: 'Out-pass and leave workflow volumes, overdue returns, and early returns.',
      columns: ['Total', 'Pending', 'Approved', 'Overdue', 'Early Return'],
      rows: [
        {
          hostelId: String(raw['hostelId'] ?? 'all'),
          hostelName: raw['hostelId'] ? 'Selected Hostel' : 'All Hostels',
          metrics: [
            Number(raw['totalRequests'] ?? 0),
            Number(byStatus['PENDING'] ?? 0),
            approved,
            Number(raw['overdueCount'] ?? 0),
            Number(raw['earlyReturnCount'] ?? 0),
          ],
          barMetric: {
            label: 'Approved Leaves',
            value: approved,
            max: total,
            displayValue: `${approved}/${Number(raw['totalRequests'] ?? 0)}`,
            tone: 'blue',
          },
        },
      ],
    };
  }

  if (kind === 'complaints') {
    const byStatus = asObj(raw['byStatus']);
    const total = Math.max(1, Number(raw['totalComplaints'] ?? 0));
    const resolved = Number(byStatus['RESOLVED'] ?? 0);
    const scopeNote =
      raw['confidentialExcluded'] === true
        ? 'Confidential ADMIN_GRIEVANCE records excluded.'
        : 'Includes authorized grievance totals.';
    return {
      kind,
      subtitle: `Complaints summary. ${scopeNote}`,
      columns: ['Total', 'Submitted', 'Under Review', 'Resolved', 'Dismissed'],
      rows: [
        {
          hostelId: String(raw['hostelId'] ?? 'all'),
          hostelName: raw['hostelId'] ? 'Selected Hostel' : 'All Hostels',
          metrics: [
            Number(raw['totalComplaints'] ?? 0),
            Number(byStatus['SUBMITTED'] ?? 0),
            Number(byStatus['UNDER_REVIEW'] ?? 0),
            resolved,
            Number(byStatus['DISMISSED'] ?? 0),
          ],
          barMetric: {
            label: 'Resolved',
            value: resolved,
            max: total,
            displayValue: `${resolved}/${Number(raw['totalComplaints'] ?? 0)}`,
            tone: 'success',
          },
        },
      ],
    };
  }

  if (kind === 'clearance') {
    const byClearance = asObj(raw['byClearanceStatus']);
    const totalClr = Math.max(1, Number(raw['totalClearanceRequests'] ?? 0));
    const cleared = Number(byClearance['FULLY_CLEARED'] ?? 0);
    return {
      kind,
      subtitle: 'Final checkout clearance stages, damage charges, security refunds, and semester freezes.',
      columns: ['Clearances', 'Fully Cleared', 'Damages (PKR)', 'Refunds (PKR)', 'Freezes'],
      rows: [
        {
          hostelId: String(raw['hostelId'] ?? 'all'),
          hostelName: raw['hostelId'] ? 'Selected Hostel' : 'All Hostels',
          metrics: [
            Number(raw['totalClearanceRequests'] ?? 0),
            cleared,
            `PKR ${String(raw['totalDamageChargesPkr'] ?? '0.00')}`,
            `PKR ${String(raw['totalSecurityRefundsPkr'] ?? '0.00')}`,
            Number(raw['totalFreezeRequests'] ?? 0),
          ],
          barMetric: {
            label: 'Cleared',
            value: cleared,
            max: totalClr,
            displayValue: `${cleared}/${Number(raw['totalClearanceRequests'] ?? 0)}`,
            tone: 'success',
          },
        },
      ],
    };
  }

  const sc = asObj(raw['statusCounts']);
  const total = Math.max(1, Number(raw['totalRequests'] ?? 0));
  const completed = Number(sc['completed'] ?? 0);
  return {
    kind,
    subtitle: 'Maintenance workload, completion rates, and reopen counts.',
    columns: ['Total', 'Pending', 'In Progress', 'Completed', 'Reopened'],
    rows: [
      {
        hostelId: String(raw['hostelId'] ?? 'all'),
        hostelName: raw['hostelId'] ? 'Selected Hostel' : 'All Hostels',
        metrics: [
          Number(raw['totalRequests'] ?? 0),
          Number(sc['pending'] ?? 0) + Number(sc['assigned'] ?? 0),
          Number(sc['inProgress'] ?? 0),
          completed,
          Number(raw['reopenedTotalCount'] ?? 0),
        ],
        barMetric: {
          label: 'Completed',
          value: completed,
          max: total,
          displayValue: `${completed}/${Number(raw['totalRequests'] ?? 0)}`,
          tone: 'blue',
        },
      },
    ],
  };
}
