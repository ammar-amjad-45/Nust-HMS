import {
  AdminAccountPermissionRow,
  AdminAllocationMonitoringOverview,
  AdminAttendanceMonitoringOverview,
  AdminAuditLogEntry,
  AdminHostelRecord,
  AdminMessBillingOverview,
  AdminMessInvoiceRow,
  AdminStaffRecord,
  AdminStudentRecord,
  AdminSystemConfigOverview,
  GeoJsonPolygon,
  StaffAccountStatus,
} from '../models/admin.models';
import {
  HostelRoomUnit,
  HostelStructureOverview,
  ManagedAnnouncement,
  ManagerActivityEntry,
  ManagerAttendanceRow,
  ManagerMessBillingOverview,
  ManagerMessInvoiceRow,
  ManagerNightAttendanceOverview,
  ManagerStudentSummary,
  PendingAllocationsOverview,
} from '../models/manager.models';
import {
  AttendanceExceptionReason,
  MealFeedbackRecord,
  MealSlot,
  MessBillingOverview,
  MessInvoice,
  MessInvoiceFine,
  MessInvoiceStatus,
  MessMealTiming,
  MessMenuDay,
  MessMenuOverview,
  StudentAnnouncement,
  StudentAttendanceStatus,
  StudentNightAttendance,
  StudentProfile,
  StudentResidencyStatus,
  StudentRoomDetails,
} from '../models/student.models';

/**
 * Pure DTO <-> UI mappers aligning Angular portal models with Backend Contracts 00-08.
 *
 * Contract 00 conventions:
 * - All JSON fields are camelCase; enums are UPPER_SNAKE_CASE.
 * - Monetary amounts are fixed 2-decimal PKR strings (e.g. "20700.00").
 * - Nightly attendance & leave dates are evaluated in Asia/Karachi (+05:00).
 * - Geofences use RFC 7946 GeoJSON Polygon ([longitude, latitude] closed ring, >= 4 vertices).
 */

export function parsePkrAmount(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') {
    return 0;
  }
  const n = typeof value === 'string' ? Number(value) : value;
  return Number.isFinite(n) ? n : 0;
}

export function formatPkrDecimal(value: number | string): string {
  const n = typeof value === 'string' ? Number(value) : value;
  return Number.isFinite(n) ? n.toFixed(2) : '0.00';
}

export function toPktIsoTimestamp(dateOnlyOrIso: string, timePkt = '10:00:00'): string {
  const trimmed = dateOnlyOrIso.trim();
  if (!trimmed) return trimmed;
  if (trimmed.includes('T')) return trimmed;
  return `${trimmed}T${timePkt}+05:00`;
}

// ---------------------------------------------------------------------------
// Contract 01: Residency & Nested Student Profile
// ---------------------------------------------------------------------------

export function mapResidencyStatus(raw?: string | null): StudentResidencyStatus {
  switch (String(raw ?? '').toUpperCase()) {
    case 'ACTIVE':
      return 'Active';
    case 'PENDING_ALLOCATION':
      return 'Pending allocation';
    case 'FROZEN':
      return 'Frozen';
    case 'CLEARED':
      return 'Cleared';
    default:
      return (raw as StudentResidencyStatus) || 'Pending allocation';
  }
}

export interface Contract01StudentProfileDto {
  readonly profileScope?: 'FULL' | 'OPERATIONAL';
  readonly id: string;
  readonly userId?: string;
  readonly residencyStatus: string;
  readonly personal: {
    readonly fullName: string;
    readonly cmsId: string;
    readonly photoUrl?: string | null;
    readonly dateOfBirth?: string | null;
    readonly gender?: 'MALE' | 'FEMALE' | string;
  };
  readonly academic: {
    readonly school: string;
    readonly department?: string;
    readonly degree: string;
    readonly semester: number;
  };
  readonly contact: {
    readonly phone?: string | null;
    readonly email?: string | null;
    readonly permanentAddress?: string | null;
    readonly presentAddress?: string | null;
  };
  readonly guardian?: {
    readonly name?: string | null;
    readonly contactNumber?: string | null;
    readonly relationship?: string | null;
  } | null;
  readonly hostel?: {
    readonly hostelId?: string | null;
    readonly hostelName?: string | null;
    readonly hostelCode?: string | null;
    readonly joiningDate?: string | null;
    readonly roomAllocation?: {
      readonly allocationId?: string;
      readonly floorNumber?: number;
      readonly floorLabel?: string;
      readonly roomNumber?: string;
      readonly roomType?: string;
      readonly bedLabel?: string;
      readonly allocatedAt?: string;
    } | null;
  } | null;
}

export function mapContract01ProfileToUi(dto: Contract01StudentProfileDto): StudentProfile {
  const alloc = dto.hostel?.roomAllocation;
  return {
    id: dto.id,
    cmsId: dto.personal.cmsId,
    fullName: dto.personal.fullName,
    gender: dto.personal.gender === 'FEMALE' ? 'Female' : 'Male',
    dateOfBirth: dto.personal.dateOfBirth ?? null,
    school: dto.academic.school,
    department: dto.academic.department ?? null,
    program: dto.academic.degree,
    semester: dto.academic.semester,
    phone: dto.contact.phone ?? '',
    email: dto.contact.email ?? '',
    homeAddress: dto.contact.presentAddress ?? dto.contact.permanentAddress ?? null,
    permanentAddress: dto.contact.permanentAddress ?? null,
    guardianName: dto.guardian?.name ?? null,
    guardianPhone: dto.guardian?.contactNumber ?? null,
    guardianRelation: dto.guardian?.relationship ?? null,
    residencyStatus: mapResidencyStatus(dto.residencyStatus),
    assignedHostelId: dto.hostel?.hostelId ?? null,
    assignedHostelName: dto.hostel?.hostelName ?? null,
    floor: alloc?.floorLabel ?? (alloc?.floorNumber != null ? `Floor ${alloc.floorNumber}` : null),
    roomNumber: alloc?.roomNumber ?? null,
    bedLabel: alloc?.bedLabel ?? null,
    allocatedOn: alloc?.allocatedAt ?? null,
  };
}

// ---------------------------------------------------------------------------
// Contract 03: Attendance Enums & GeoJSON Polygon Helper (P2 & P4)
// ---------------------------------------------------------------------------

export function mapAttendanceStatus(raw?: string | null): StudentAttendanceStatus {
  if (!raw) return 'Not Marked';
  switch (raw.toUpperCase()) {
    case 'PRESENT_GPS':
    case 'PRESENT':
      return 'Present';
    case 'PRESENT_MANUAL':
    case 'MANUALLY VERIFIED':
      return 'Manually Verified';
    case 'ON_LEAVE':
    case 'ON LEAVE':
      return 'On Leave';
    case 'ABSENT':
      return 'Absent';
    default:
      return 'Not Marked';
  }
}

export function mapAttemptOutcomeToException(
  outcome?: string | null,
): AttendanceExceptionReason | null {
  switch (String(outcome ?? '').toUpperCase()) {
    case 'FAILED_ACCURACY':
      return 'GPS_ACCURACY_TOO_LOW';
    case 'FAILED_OUTSIDE_GEOFENCE':
      return 'OUTSIDE_HOSTEL_BOUNDARY';
    case 'FAILED_WINDOW_CLOSED':
    case 'FAILED_NO_GEOFENCE':
      return 'OTHER';
    default:
      return null;
  }
}

/**
 * Generates a closed RFC 7946 GeoJSON Polygon (`[longitude, latitude]` ring)
 * approximating a circle around a centre coordinate and radius in metres.
 * Used as an optional helper for Admin Geofence configuration (Decision P2).
 */
export function buildGeoJsonPolygonFromCircle(
  latitude: number,
  longitude: number,
  radiusMeters: number,
  segments = 16,
): GeoJsonPolygon {
  const latRad = (latitude * Math.PI) / 180;
  const degLat = radiusMeters / 111_320;
  const degLng = radiusMeters / (111_320 * Math.max(Math.cos(latRad), 0.01));
  const ring: [number, number][] = [];

  for (let i = 0; i < segments; i++) {
    const theta = (2 * Math.PI * i) / segments;
    const lng = Number((longitude + degLng * Math.cos(theta)).toFixed(6));
    const lat = Number((latitude + degLat * Math.sin(theta)).toFixed(6));
    ring.push([lng, lat]);
  }
  ring.push([...ring[0]] as [number, number]);
  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}

export function validateGeoJsonPolygon(value: unknown): string | null {
  if (!value || typeof value !== 'object') {
    return 'Geofence must be a valid GeoJSON Polygon object.';
  }
  const poly = value as Partial<GeoJsonPolygon>;
  if (poly.type !== 'Polygon' || !Array.isArray(poly.coordinates) || poly.coordinates.length === 0) {
    return 'GeoJSON must have type "Polygon" with at least one linear ring in coordinates.';
  }
  const ring = poly.coordinates[0];
  if (!Array.isArray(ring) || ring.length < 4) {
    return 'Polygon outer ring must contain at least 4 [longitude, latitude] coordinate pairs.';
  }
  for (const pt of ring) {
    if (
      !Array.isArray(pt) ||
      pt.length < 2 ||
      typeof pt[0] !== 'number' ||
      typeof pt[1] !== 'number' ||
      pt[0] < -180 ||
      pt[0] > 180 ||
      pt[1] < -90 ||
      pt[1] > 90
    ) {
      return 'Every coordinate must be a valid [longitude, latitude] numeric pair.';
    }
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    return 'Polygon ring must be closed (first coordinate must match last coordinate).';
  }
  return null;
}

// ---------------------------------------------------------------------------
// Contract 05: Mess Invoice & Payment Channel Enums
// ---------------------------------------------------------------------------

export function mapInvoiceStatus(raw?: string | null, isOverdue = false): MessInvoiceStatus {
  const upper = String(raw ?? '').toUpperCase();
  if (upper === 'PAID') return 'Paid';
  if (upper === 'PENDING_VERIFICATION') return 'Pending Verification';
  if (upper === 'OVERDUE' || (upper === 'UNPAID' && isOverdue)) return 'Overdue';
  return 'Unpaid';
}

export function toContractPaymentChannel(
  channel?: string | null,
): 'ASKARI_BANK' | 'ONE_BILL' | 'OTHER_BANK' {
  const upper = String(channel ?? '').toUpperCase();
  if (upper.includes('ASKARI')) return 'ASKARI_BANK';
  if (upper.includes('1BILL') || upper.includes('ONE_BILL') || upper.includes('ONEBILL')) {
    return 'ONE_BILL';
  }
  return 'OTHER_BANK';
}

export type ContractMaintenanceCategory =
  | 'ELECTRICAL'
  | 'PLUMBING'
  | 'FURNITURE'
  | 'CLEANING'
  | 'OTHER';

export function toContractMaintenanceCategory(
  category?: string | null,
): ContractMaintenanceCategory {
  const normalized = String(category ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s&-]+/g, '_');
  switch (normalized) {
    case 'ELECTRICAL':
      return 'ELECTRICAL';
    case 'PLUMBING':
      return 'PLUMBING';
    case 'FURNITURE':
    case 'CARPENTRY':
    case 'FURNITURE_CARPENTRY':
      return 'FURNITURE';
    case 'CLEANING':
      return 'CLEANING';
    default:
      return 'OTHER';
  }
}

export type ContractComplaintCategory =
  | 'MESS_SERVICE'
  | 'CLEANLINESS'
  | 'AMENITIES'
  | 'STAFF_BEHAVIOUR'
  | 'ADMIN_GRIEVANCE'
  | 'OTHER';

export function toContractComplaintCategory(
  category?: string | null,
): ContractComplaintCategory {
  const normalized = String(category ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s&-]+/g, '_');
  switch (normalized) {
    case 'MESS':
    case 'MESS_SERVICE':
      return 'MESS_SERVICE';
    case 'CLEANLINESS':
      return 'CLEANLINESS';
    case 'ROOM':
    case 'AMENITIES':
    case 'ROOM_AMENITIES':
      return 'AMENITIES';
    case 'STAFF_CONDUCT':
    case 'STAFF_BEHAVIOUR':
    case 'STAFF_BEHAVIOR':
      return 'STAFF_BEHAVIOUR';
    case 'ADMIN_GRIEVANCE':
      return 'ADMIN_GRIEVANCE';
    default:
      return 'OTHER';
  }
}

export type ContractVehicleType = 'CAR' | 'MOTORCYCLE' | 'BICYCLE' | 'OTHER';

export function toContractVehicleType(vehicleType?: string | null): ContractVehicleType {
  switch (String(vehicleType ?? '').trim().toUpperCase()) {
    case 'CAR':
      return 'CAR';
    case 'MOTORCYCLE':
      return 'MOTORCYCLE';
    case 'BICYCLE':
      return 'BICYCLE';
    default:
      return 'OTHER';
  }
}

// ---------------------------------------------------------------------------
// Contract 06 / 07 / 08: Generic Status Label Formatter & Domain Mappers
// ---------------------------------------------------------------------------

export function formatContractEnumLabel(raw?: string | null): string {
  if (!raw) return '—';
  return raw
    .toLowerCase()
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

function asArray(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v) ? (v as Record<string, unknown>[]) : [];
}

// ---------------------------------------------------------------------------
// Contract 02: Hostels, Room Structure, Allocations, Student My Room, Audit
// ---------------------------------------------------------------------------

export function mapGeofenceDtoToSummary(raw: unknown): AdminHostelRecord['geofence'] {
  if (!raw || typeof raw !== 'object') {
    return { isActive: false, boundary: null };
  }
  const obj = raw as Record<string, unknown>;
  const boundary = obj['boundary'] as GeoJsonPolygon | null | undefined;
  const isActive = obj['isActive'] !== false && Boolean(boundary?.coordinates?.[0]?.length);
  const ring = boundary?.coordinates?.[0];

  if (!Array.isArray(ring) || ring.length < 3) {
    return {
      isActive: Boolean(obj['isActive']),
      boundary: boundary ?? null,
      latitude: typeof obj['latitude'] === 'number' ? obj['latitude'] : undefined,
      longitude: typeof obj['longitude'] === 'number' ? obj['longitude'] : undefined,
      radiusMeters: typeof obj['radiusMeters'] === 'number' ? obj['radiusMeters'] : undefined,
    };
  }

  const pts = ring.slice(0, ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.length - 1 : ring.length);
  const avgLng = pts.reduce((s, p) => s + p[0], 0) / Math.max(1, pts.length);
  const avgLat = pts.reduce((s, p) => s + p[1], 0) / Math.max(1, pts.length);
  const latRad = (avgLat * Math.PI) / 180;
  let maxDist = 0;
  for (const [lng, lat] of pts) {
    const dLat = (lat - avgLat) * 111_320;
    const dLng = (lng - avgLng) * 111_320 * Math.max(Math.cos(latRad), 0.01);
    const d = Math.hypot(dLat, dLng);
    if (d > maxDist) maxDist = d;
  }

  return {
    boundary: boundary ?? null,
    isActive,
    latitude: Number(avgLat.toFixed(6)),
    longitude: Number(avgLng.toFixed(6)),
    radiusMeters: Math.round(maxDist) || 100,
  };
}

export function mapHostelSummaryToAdminRecord(raw: Record<string, unknown>): AdminHostelRecord {
  if ('active' in raw && 'geofence' in raw && 'gender' in raw) {
    return raw as unknown as AdminHostelRecord;
  }
  const occ = asRecord(raw['occupancy']);
  const totalFloors = Number(occ['totalFloors'] ?? 0);
  const totalRooms = Number(occ['totalRooms'] ?? 0);
  const totalBeds = Number(occ['totalBeds'] ?? 0);
  const occupiedBeds = Number(occ['occupiedBeds'] ?? 0);
  return {
    id: String(raw['id'] ?? ''),
    code: String(raw['code'] ?? ''),
    name: String(raw['name'] ?? ''),
    gender: String(raw['genderType'] ?? '').toUpperCase() === 'FEMALE' ? 'Girls' : 'Boys',
    active: raw['isActive'] !== false,
    floors: totalFloors,
    totalRooms,
    roomsPerFloor: totalFloors > 0 ? Math.round(totalRooms / totalFloors) : 0,
    bedsPerRoom: totalRooms > 0 ? Math.round(totalBeds / totalRooms) : 0,
    totalBeds,
    occupiedBeds,
    activeResidentsCount: occupiedBeds,
    outOfServiceRoomsCount: 0,
    geofence: raw['geofence'] ? mapGeofenceDtoToSummary(raw['geofence']) : { isActive: false },
  };
}

export function mapHostelStructureToOverview(raw: Record<string, unknown>): HostelStructureOverview {
  if ('rooms' in raw && 'hostelName' in raw && !('hostel' in raw)) {
    return raw as unknown as HostelStructureOverview;
  }
  const hostel = asRecord(raw['hostel']);
  const occ = asRecord(hostel['occupancy']);
  const floors = asArray(raw['floors']);
  const rooms: HostelRoomUnit[] = [];

  for (const floor of floors) {
    const floorNum = Number(floor['floorNumber'] ?? 0);
    for (const room of asArray(floor['rooms'])) {
      const statusUpper = String(room['status'] ?? '').toUpperCase();
      rooms.push({
        roomId: String(room['id'] ?? ''),
        floor: floorNum,
        roomNumber: String(room['roomNumber'] ?? ''),
        outOfService: statusUpper === 'MAINTENANCE' || statusUpper === 'INACTIVE',
        beds: asArray(room['beds']).map((bed) => {
          const occupant = bed['activeOccupant'] ? asRecord(bed['activeOccupant']) : null;
          const bedStatus = String(bed['status'] ?? '').toUpperCase();
          return {
            bedId: String(bed['id'] ?? ''),
            letter: String(bed['bedLabel'] ?? ''),
            occupied: bedStatus === 'OCCUPIED' || occupant !== null,
            occupant: occupant
              ? {
                  studentId: String(occupant['studentId'] ?? ''),
                  fullName: String(occupant['fullName'] ?? ''),
                  cmsId: String(occupant['cmsId'] ?? ''),
                  allocatedOn: (occupant['allocatedAt'] as string | null) ?? null,
                }
              : null,
          };
        }),
      });
    }
  }

  return {
    hostelId: String(hostel['id'] ?? ''),
    hostelName: String(hostel['name'] ?? ''),
    gender: hostel['genderType'] ? String(hostel['genderType']) : null,
    totalFloors: Number(occ['totalFloors'] ?? floors.length),
    totalBeds: Number(occ['totalBeds'] ?? 0),
    occupiedBeds: Number(occ['occupiedBeds'] ?? 0),
    availableBeds: Number(occ['availableBeds'] ?? 0),
    rooms,
  };
}

export function mapPendingAllocationsToOverview(
  pendingRaw: readonly Record<string, unknown>[],
  structure?: HostelStructureOverview | null,
  allocationsRaw: readonly Record<string, unknown>[] = [],
): PendingAllocationsOverview {
  return {
    pendingStudents: pendingRaw.map((s) => ({
      studentId: String(s['studentId'] ?? s['id'] ?? ''),
      cmsId: String(s['cmsId'] ?? ''),
      fullName: String(s['fullName'] ?? ''),
      program: s['degree'] ? String(s['degree']) : (s['program'] as string | null) ?? null,
      semester: typeof s['semester'] === 'number' ? s['semester'] : null,
      assignedOn: (s['joiningDate'] as string | null) ?? null,
    })),
    availableRooms: (structure?.rooms ?? []).filter(
      (r) => !r.outOfService && r.beds.some((b) => !b.occupied),
    ),
    recentHistory: allocationsRaw.map((a) => ({
      timestamp: String(a['releasedAt'] ?? a['allocatedAt'] ?? a['createdAt'] ?? ''),
      action: a['isActive'] ? 'Allocated' : 'Released',
      actor: 'Hostel Office',
      fromBed: !a['isActive'] ? `${String(a['roomNumber'] ?? '')}-${String(a['bedLabel'] ?? '')}` : null,
      toBed: a['isActive'] ? `${String(a['roomNumber'] ?? '')}-${String(a['bedLabel'] ?? '')}` : null,
      note: (a['releaseReason'] as string | null) ?? (a['remarks'] as string | null) ?? null,
    })),
  };
}

export function mapAllocationsToMonitoringOverview(
  allocationsRaw: readonly Record<string, unknown>[],
): AdminAllocationMonitoringOverview {
  const activeRows = allocationsRaw.filter((a) => a['isActive'] === true);
  return {
    currentAllocations: activeRows.map((a) => ({
      id: String(a['studentId'] ?? ''),
      cmsId: String(a['cmsId'] ?? ''),
      fullName: String(a['studentName'] ?? ''),
      gender: 'M',
      program: '—',
      semester: 1,
      hostelId: String(a['hostelId'] ?? ''),
      hostelName: (a['hostelName'] as string | null) ?? null,
      floor: a['floorNumber'] != null ? `Floor ${String(a['floorNumber'])}` : null,
      roomNumber: (a['roomNumber'] as string | null) ?? null,
      bedLabel: (a['bedLabel'] as string | null) ?? null,
      residencyStatus: 'Active',
      allocatedOn: (a['allocatedAt'] as string | null) ?? null,
    })),
    pendingAllocations: [],
    transferAndHistory: allocationsRaw.map((a) => ({
      timestamp: String(a['releasedAt'] ?? a['allocatedAt'] ?? a['createdAt'] ?? ''),
      action: a['isActive'] ? 'Allocated' : 'Released',
      actor: 'Hostel Office',
      fromBed: !a['isActive'] ? `${String(a['roomNumber'] ?? '')}-${String(a['bedLabel'] ?? '')}` : null,
      toBed: a['isActive'] ? `${String(a['roomNumber'] ?? '')}-${String(a['bedLabel'] ?? '')}` : null,
      note: (a['releaseReason'] as string | null) ?? (a['remarks'] as string | null) ?? null,
      studentName: String(a['studentName'] ?? ''),
      cmsId: String(a['cmsId'] ?? ''),
      hostelName: (a['hostelName'] as string | null) ?? null,
    })),
  };
}

export function mapStudentRoomDtoToUi(raw: Record<string, unknown>): StudentRoomDetails {
  if ('roommates' in raw && 'history' in raw && !('currentAllocation' in raw)) {
    return raw as unknown as StudentRoomDetails;
  }
  const hostel = raw['hostel'] ? asRecord(raw['hostel']) : null;
  const alloc = raw['currentAllocation'] ? asRecord(raw['currentAllocation']) : null;
  const managers = asArray(raw['managerContacts']);
  const history = asArray(raw['allocationHistory']);
  const roomTypeMap: Record<string, number> = { SINGLE: 1, DOUBLE: 2, TRIPLE: 3, QUAD: 4 };
  const roomTypeUpper = String(alloc?.['roomType'] ?? '').toUpperCase();

  return {
    residencyStatus: mapResidencyStatus(String(raw['residencyStatus'] ?? '')),
    hostelId: hostel ? String(hostel['hostelId'] ?? '') : null,
    hostelName: hostel ? String(hostel['hostelName'] ?? '') : null,
    floor: alloc ? String(alloc['floorLabel'] || `Floor ${String(alloc['floorNumber'] ?? 0)}`) : null,
    roomNumber: alloc ? String(alloc['roomNumber'] ?? '') : null,
    bedLabel: alloc ? String(alloc['bedLabel'] ?? '') : null,
    roomCapacity: roomTypeMap[roomTypeUpper] ?? null,
    allocatedOn: alloc ? String(alloc['allocatedAt'] ?? '') : null,
    hostelManagerName: managers[0] ? String(managers[0]['fullName'] ?? '') : null,
    roommates: asArray(alloc?.['roommates']).map((r) => ({
      id: String(r['studentId'] ?? ''),
      fullName: String(r['fullName'] ?? ''),
      bedLabel: String(r['bedLabel'] ?? ''),
      program: null,
    })),
    history: history.map((h) => ({
      timestamp: String(h['releasedAt'] ?? h['allocatedAt'] ?? ''),
      action: h['isActive'] ? 'Allocated' : 'Released',
      actor: 'Hostel Office',
      fromBed: !h['isActive'] ? `${String(h['roomNumber'] ?? '')}-${String(h['bedLabel'] ?? '')}` : null,
      toBed: h['isActive'] ? `${String(h['roomNumber'] ?? '')}-${String(h['bedLabel'] ?? '')}` : null,
      note: (h['releaseReason'] as string | null) ?? null,
    })),
  };
}

export function mapAuditLogDtoToEntry(raw: Record<string, unknown>): AdminAuditLogEntry {
  if ('timestamp' in raw && 'actorName' in raw && 'recordRef' in raw) {
    return raw as unknown as AdminAuditLogEntry;
  }
  const actionStr = String(raw['action'] ?? '');
  return {
    id: String(raw['id'] ?? ''),
    timestamp: String(raw['createdAt'] ?? ''),
    actorName: String(raw['actorName'] ?? raw['actorIdentifier'] ?? 'System'),
    actorRole: formatContractEnumLabel(String(raw['actorRole'] ?? '')),
    action: formatContractEnumLabel(actionStr),
    recordRef: `${String(raw['entityType'] ?? '')}${raw['entityId'] ? ` (${String(raw['entityId']).slice(0, 8)})` : ''}`,
    hostelName: (raw['hostelName'] as string | null) ?? null,
    previousValue: raw['previousValues'] ? JSON.stringify(raw['previousValues']) : null,
    newValue: raw['newValues'] ? JSON.stringify(raw['newValues']) : null,
    result: formatContractEnumLabel(String(raw['result'] ?? 'SUCCESS')),
    confidential: /grievance|confidential/i.test(
      `${actionStr} ${JSON.stringify(raw['newValues'] ?? {})}`,
    ),
  };
}

// ---------------------------------------------------------------------------
// Contract 03: Attendance & System Config
// ---------------------------------------------------------------------------

export function mapAttendanceRecordToStudentNight(
  raw: Record<string, unknown>,
  fallbackAttemptsUsed = 1,
): StudentNightAttendance {
  if ('attempts' in raw && 'attemptsUsed' in raw && 'needsReview' in raw) {
    return raw as unknown as StudentNightAttendance;
  }
  const verifiedBy = raw['verifiedBy'] ? asRecord(raw['verifiedBy']) : null;
  const methodUpper = String(raw['verificationMethod'] ?? '').toUpperCase();
  return {
    date: String(raw['attendanceDate'] ?? ''),
    status: mapAttendanceStatus(String(raw['status'] ?? '')),
    needsReview: false,
    method: methodUpper === 'MANUAL' ? 'Manual' : methodUpper === 'GPS' ? 'GPS' : null,
    verifiedAt: (raw['submittedAt'] as string | null) ?? null,
    verifiedBy: verifiedBy ? String(verifiedBy['fullName'] ?? '') : null,
    accuracyMeters: typeof raw['accuracyMeters'] === 'number' ? raw['accuracyMeters'] : null,
    manualReason: (raw['manualReason'] as string | null) ?? null,
    attemptsUsed: fallbackAttemptsUsed,
    maxAttemptsPerSubmission: 3,
    attempts: [],
  };
}

function mapAttendanceRecordsToRows(
  recordsRaw: readonly Record<string, unknown>[],
  exceptionsRaw: readonly Record<string, unknown>[],
  date: string,
): ManagerAttendanceRow[] {
  const excByStudent = new Map<string, Record<string, unknown>[]>();
  for (const exc of exceptionsRaw) {
    const sid = String(exc['studentId'] ?? '');
    if (!sid) continue;
    const list = excByStudent.get(sid) ?? [];
    list.push(exc);
    excByStudent.set(sid, list);
  }

  const seenStudents = new Set<string>();
  const rows: ManagerAttendanceRow[] = [];

  for (const rec of recordsRaw) {
    const stu = asRecord(rec['student']);
    const sid = String(rec['studentId'] ?? stu['id'] ?? '');
    seenStudents.add(sid);
    const verifiedBy = rec['verifiedBy'] ? asRecord(rec['verifiedBy']) : null;
    const stuExcs = excByStudent.get(sid) ?? [];
    const methodUpper = String(rec['verificationMethod'] ?? '').toUpperCase();

    rows.push({
      studentId: sid,
      cmsId: String(stu['cmsId'] ?? ''),
      fullName: String(stu['fullName'] ?? ''),
      date: String(rec['attendanceDate'] ?? date),
      status: mapAttendanceStatus(String(rec['status'] ?? '')),
      needsReview: false,
      method: methodUpper === 'MANUAL' ? 'Manual' : methodUpper === 'GPS' ? 'GPS' : null,
      verifiedAt: (rec['submittedAt'] as string | null) ?? null,
      verifiedBy: verifiedBy ? String(verifiedBy['fullName'] ?? '') : null,
      accuracyMeters: typeof rec['accuracyMeters'] === 'number' ? rec['accuracyMeters'] : null,
      manualReason: (rec['manualReason'] as string | null) ?? null,
      attempts: stuExcs.map((e) => ({
        attemptNumber: Number(e['attemptNumber'] ?? 1),
        timestamp: String(e['attemptedAt'] ?? ''),
        verified: String(e['outcome'] ?? '').toUpperCase() === 'PASSED',
        resultLabel: String(e['failureMessage'] ?? e['outcome'] ?? ''),
        accuracyMeters: typeof e['accuracyMeters'] === 'number' ? e['accuracyMeters'] : null,
        exceptionReason: mapAttemptOutcomeToException(String(e['outcome'] ?? '')),
        countedTowardsLimit: true,
      })),
    });
  }

  for (const [sid, excs] of excByStudent.entries()) {
    if (seenStudents.has(sid) || excs.length === 0) continue;
    const latest = excs[excs.length - 1];
    const stu = asRecord(latest['student']);
    rows.push({
      studentId: sid,
      cmsId: String(stu['cmsId'] ?? ''),
      fullName: String(stu['fullName'] ?? ''),
      date: String(latest['attendanceDate'] ?? date),
      status: 'Not Marked',
      needsReview: latest['isResolvedManually'] !== true,
      exceptionReason: mapAttemptOutcomeToException(String(latest['outcome'] ?? '')),
      exceptionMessage: (latest['failureMessage'] as string | null) ?? null,
      attempts: excs.map((e) => ({
        attemptNumber: Number(e['attemptNumber'] ?? 1),
        timestamp: String(e['attemptedAt'] ?? ''),
        verified: false,
        resultLabel: String(e['failureMessage'] ?? e['outcome'] ?? ''),
        accuracyMeters: typeof e['accuracyMeters'] === 'number' ? e['accuracyMeters'] : null,
        exceptionReason: mapAttemptOutcomeToException(String(e['outcome'] ?? '')),
        countedTowardsLimit: true,
      })),
    });
  }

  return rows;
}

export function mapAttendanceToManagerOverview(
  recordsRaw: readonly Record<string, unknown>[],
  exceptionsRaw: readonly Record<string, unknown>[],
  date: string,
  configRaw?: Record<string, unknown> | null,
): ManagerNightAttendanceOverview {
  const rows = mapAttendanceRecordsToRows(recordsRaw, exceptionsRaw, date);
  const gpsVerified = rows.filter((r) => r.status === 'Present').length;
  const manuallyVerified = rows.filter((r) => r.status === 'Manually Verified').length;
  const onLeave = rows.filter((r) => r.status === 'On Leave').length;
  const absent = rows.filter((r) => r.status === 'Absent').length;
  const notMarked = rows.filter((r) => r.status === 'Not Marked').length;
  const needsReviewCount = rows.filter((r) => r.needsReview).length;

  return {
    date,
    snapshot: {
      session: {
        state: 'completed',
        windowStartLabel: String(configRaw?.['windowStartTime'] ?? '22:30'),
        windowEndLabel: String(configRaw?.['windowEndTime'] ?? '23:30'),
        accuracyThresholdMeters: Number(configRaw?.['gpsAccuracyThresholdMeters'] ?? 50),
        maxAttemptsPerSubmission: Number(configRaw?.['maxGpsAttempts'] ?? 3),
        canSubmitNow: false,
      },
      expected: rows.length,
      presentTotal: gpsVerified + manuallyVerified,
      gpsVerified,
      manuallyVerified,
      onLeave,
      absent,
      notMarked,
      needsReviewCount,
      flaggedExceptionsCount: exceptionsRaw.length,
    },
    rows,
  };
}

export function mapAttendanceToAdminOverview(
  recordsRaw: readonly Record<string, unknown>[],
  exceptionsRaw: readonly Record<string, unknown>[],
  date: string,
  configRaw?: Record<string, unknown> | null,
): AdminAttendanceMonitoringOverview {
  const mgr = mapAttendanceToManagerOverview(recordsRaw, exceptionsRaw, date, configRaw);
  const hostelMap = new Map<
    string,
    { id: string; name: string; recs: Record<string, unknown>[] }
  >();
  for (const r of recordsRaw) {
    const h = asRecord(r['hostel']);
    const hid = String(h['id'] ?? r['hostelId'] ?? '');
    if (!hid) continue;
    const entry = hostelMap.get(hid) ?? { id: hid, name: String(h['name'] ?? hid), recs: [] };
    entry.recs.push(r);
    hostelMap.set(hid, entry);
  }

  return {
    date,
    snapshot: mgr.snapshot,
    byHostel: [...hostelMap.values()].map((h) => {
      const gps = h.recs.filter((r) => String(r['status']) === 'PRESENT_GPS').length;
      const man = h.recs.filter((r) => String(r['status']) === 'PRESENT_MANUAL').length;
      const leave = h.recs.filter((r) => String(r['status']) === 'ON_LEAVE').length;
      const abs = h.recs.filter((r) => String(r['status']) === 'ABSENT').length;
      const tot = h.recs.length;
      return {
        hostelId: h.id,
        hostelName: h.name,
        expected: tot,
        gpsVerified: gps,
        manuallyVerified: man,
        onLeave: leave,
        absent: abs,
        notMarked: 0,
        flaggedForReviewCount: 0,
        attendanceRatePercent: tot > 0 ? Math.round(((gps + man) / tot) * 100) : 0,
      };
    }),
    records: mgr.rows.map((row, idx) => {
      const rawHostel = asRecord(recordsRaw[idx]?.['hostel']);
      return {
        ...row,
        hostelId: String(rawHostel['id'] ?? ''),
        hostelName: String(rawHostel['name'] ?? 'Assigned Hostel'),
      };
    }),
  };
}

export function mapSystemConfigDtoToOverview(raw: Record<string, unknown>): AdminSystemConfigOverview {
  if ('attendance' in raw && 'academicSession' in raw) {
    return raw as unknown as AdminSystemConfigOverview;
  }
  return {
    attendance: {
      sessionStartPkt: String(raw['windowStartTime'] ?? '22:30'),
      sessionEndPkt: String(raw['windowEndTime'] ?? '23:30'),
      gpsAccuracyThresholdMeters: Number(raw['gpsAccuracyThresholdMeters'] ?? 50),
      maxGpsAttemptsPerSubmission: Number(raw['maxGpsAttempts'] ?? 3),
      managerRefreshSeconds: 30,
    },
    configuredHostelsCount: 0,
    billingSummary: {
      currentRateLabel: 'Configured in Mess & Billing',
      maxMessOffDaysPerMonth: 12,
      issueDay: 1,
      dueDay: 10,
      lateFinesFinalized: true,
    },
    academicSession: {
      name: 'Current Academic Session',
      startDate: '',
      endDate: '',
      delayedClearanceDays: 7,
    },
    notifications: {
      inAppEnabled: true,
      emailEnabled: false,
      smsEnabled: false,
    },
    adminPermissions: [],
  };
}

// ---------------------------------------------------------------------------
// Contract 05: Mess Invoices, Menu & Feedback
// ---------------------------------------------------------------------------

export function mapMessInvoiceDtoToStudentInvoice(inv: Record<string, unknown>): MessInvoice {
  if ('period' in inv && 'totalPayablePkr' in inv && 'baseMessChargesPkr' in inv) {
    return inv as unknown as MessInvoice;
  }
  const verification = inv['paymentVerification'] ? asRecord(inv['paymentVerification']) : null;
  const fines: MessInvoiceFine[] = [];
  const lateFine = parsePkrAmount(inv['lateFineApplied'] as string | number);
  if (lateFine > 0) {
    const stage = inv['applicableLateFineStage'];
    fines.push({
      label: stage != null ? `Late fine (Stage ${String(stage)})` : 'Late fine',
      amountPkr: lateFine,
    });
  }
  const security = parsePkrAmount(inv['refundableSecurity'] as string | number);
  if (security > 0) {
    fines.push({ label: 'Refundable security', amountPkr: security });
  }
  const adjustment = parsePkrAmount(inv['adjustmentsTotal'] as string | number);
  if (adjustment !== 0) {
    fines.push({ label: 'Adjustments', amountPkr: adjustment });
  }

  const daysInMonth = Number(inv['daysInMonth'] ?? 30);
  const messOffDays = Number(inv['eligibleMessOffDays'] ?? 0);

  return {
    id: String(inv['id'] ?? ''),
    period: String(inv['billingMonth'] ?? ''),
    billingPeriodLabel: String(inv['billingMonth'] ?? ''),
    status: mapInvoiceStatus(String(inv['status'] ?? ''), inv['isOverdue'] === true),
    issuedOn: String(inv['issueDate'] ?? ''),
    dueOn: String(inv['dueDate'] ?? ''),
    oneBillReference: String(inv['oneBillReference'] ?? ''),
    baseMessChargesPkr: parsePkrAmount(inv['baseMessAmount'] as string | number),
    billedDays: Math.max(0, daysInMonth - messOffDays),
    approvedMessOffDays: messOffDays,
    messOffDeductionPkr: parsePkrAmount(inv['messOffDeduction'] as string | number),
    fines,
    totalPayablePkr: parsePkrAmount(inv['currentTotalPayable'] as string | number),
    payment: verification
      ? {
          channel:
            String(verification['paymentChannel'] ?? '').toUpperCase() === 'ONE_BILL'
              ? '1BILL'
              : 'Bank deposit',
          transactionReference: String(verification['bankTransactionRef'] ?? ''),
          paidOn: String(verification['paidAt'] ?? ''),
          amountPkr: parsePkrAmount(verification['amountVerified'] as string | number),
          verifiedOn: (verification['verifiedAt'] as string | null) ?? null,
          verifiedByDepartment: (verification['responsibleDepartment'] as string | null) ?? null,
        }
      : null,
  };
}

export function mapMessInvoicesToStudentOverview(raw: Record<string, unknown>): MessBillingOverview {
  if ('currentInvoice' in raw && 'invoiceHistory' in raw) {
    return raw as unknown as MessBillingOverview;
  }
  const invoices = asArray(raw['invoices']).map(mapMessInvoiceDtoToStudentInvoice);
  return {
    currentInvoice: invoices[0] ?? null,
    invoiceHistory: invoices,
    maxMessOffDaysPerMonth: 12,
  };
}

export function mapMessInvoicesToManagerOverview(
  rawList: readonly Record<string, unknown>[],
  period?: string,
): ManagerMessBillingOverview {
  const rows: ManagerMessInvoiceRow[] = rawList.map((inv) => {
    const stu = asRecord(inv['student']);
    return {
      invoiceId: String(inv['id'] ?? ''),
      period: String(inv['billingMonth'] ?? ''),
      studentId: String(stu['id'] ?? ''),
      cmsId: String(stu['cmsId'] ?? ''),
      fullName: String(stu['fullName'] ?? ''),
      approvedMessOffDays: Number(inv['eligibleMessOffDays'] ?? 0),
      approvedLeaveRanges: [],
      totalPayablePkr: parsePkrAmount(inv['currentTotalPayable'] as string | number),
      status: mapInvoiceStatus(String(inv['status'] ?? ''), inv['isOverdue'] === true),
    };
  });

  const paidCount = rows.filter((r) => r.status === 'Paid').length;
  const pendingVerificationCount = rows.filter((r) => r.status === 'Pending Verification').length;
  const unpaidOrOverdue = rows.filter((r) => r.status === 'Unpaid' || r.status === 'Overdue');
  const outstandingTotalPkr = rows
    .filter((r) => r.status !== 'Paid')
    .reduce((sum, r) => sum + r.totalPayablePkr, 0);

  return {
    period: period || rows[0]?.period || new Date().toISOString().slice(0, 7),
    totalInvoices: rows.length,
    paidCount,
    pendingVerificationCount,
    unpaidOrOverdueCount: unpaidOrOverdue.length,
    outstandingTotalPkr,
    rows,
  };
}

export function mapMessInvoicesToAdminOverview(
  rawList: readonly Record<string, unknown>[],
  cfg: Record<string, unknown> | null,
  period?: string,
): AdminMessBillingOverview {
  const invoices: AdminMessInvoiceRow[] = rawList.map((inv) => {
    const stu = asRecord(inv['student']);
    const hostel = asRecord(inv['hostel']);
    const verification = inv['paymentVerification'] ? asRecord(inv['paymentVerification']) : null;
    return {
      invoiceId: String(inv['id'] ?? ''),
      period: String(inv['billingMonth'] ?? ''),
      studentId: String(stu['id'] ?? ''),
      cmsId: String(stu['cmsId'] ?? ''),
      fullName: String(stu['fullName'] ?? ''),
      hostelId: String(hostel['id'] ?? ''),
      hostelName: String(hostel['name'] ?? ''),
      approvedMessOffDays: Number(inv['eligibleMessOffDays'] ?? 0),
      finesTotalPkr: parsePkrAmount(inv['lateFineApplied'] as string | number),
      totalPayablePkr: parsePkrAmount(inv['currentTotalPayable'] as string | number),
      status: mapInvoiceStatus(String(inv['status'] ?? ''), inv['isOverdue'] === true),
      paymentChannel: verification
        ? String(verification['paymentChannel'] ?? '') === 'ASKARI_BANK'
          ? 'Askari Bank'
          : String(verification['paymentChannel'] ?? '')
        : null,
      transactionReference: verification ? String(verification['bankTransactionRef'] ?? '') : null,
      paidOn: verification ? String(verification['paidAt'] ?? '') : null,
    };
  });

  const paidCount = invoices.filter((i) => i.status === 'Paid').length;
  const pendingVerificationCount = invoices.filter((i) => i.status === 'Pending Verification').length;
  const unpaidCount = invoices.filter((i) => i.status === 'Unpaid').length;
  const overdueCount = invoices.filter((i) => i.status === 'Overdue').length;
  const periods = [...new Set(invoices.map((i) => i.period).filter(Boolean))];

  return {
    period: period || periods[0] || new Date().toISOString().slice(0, 7),
    availablePeriods: periods.length > 0 ? periods : [new Date().toISOString().slice(0, 7)],
    summary: {
      billedTotalPkr: invoices.reduce((s, i) => s + i.totalPayablePkr, 0),
      paidCount,
      pendingVerificationCount,
      unpaidCount,
      overdueCount,
      outstandingTotalPkr: invoices
        .filter((i) => i.status !== 'Paid')
        .reduce((s, i) => s + i.totalPayablePkr, 0),
      totalMessOffDays: invoices.reduce((s, i) => s + i.approvedMessOffDays, 0),
      totalFinesPkr: invoices.reduce((s, i) => s + i.finesTotalPkr, 0),
    },
    invoices,
    rules: {
      currentRateAmountPkr: parsePkrAmount((cfg?.['monthlyRatePkr'] as string) ?? '20700.00'),
      currentRateDays: Number(cfg?.['referenceDaysPerMonth'] ?? 31),
      rateHistory: [],
      invoiceIssueDay: 1,
      invoiceDueDay: Number(cfg?.['defaultDueDayOfMonth'] ?? 10),
      maxMessOffDaysPerMonth: Number(cfg?.['maxMessOffDaysPerMonth'] ?? 12),
      lateFinesFinalized: Array.isArray(cfg?.['lateFineStages']) && cfg['lateFineStages'].length > 0,
      lateFineMode: (cfg?.['lateFineMode'] as 'REPLACEMENT' | 'CUMULATIVE' | null) ?? null,
      lateFineStages: Array.isArray(cfg?.['lateFineStages'])
        ? (cfg['lateFineStages'] as AdminMessBillingOverview['rules']['lateFineStages'])
        : [],
    },
  };
}

export function mapMessFeedbackDtoToRecord(raw: Record<string, unknown>): MealFeedbackRecord {
  if ('date' in raw && 'meal' in raw) {
    return raw as unknown as MealFeedbackRecord;
  }
  const mealUpper = String(raw['mealType'] ?? '').toUpperCase();
  const meal: MealSlot =
    mealUpper === 'BREAKFAST' ? 'Breakfast' : mealUpper === 'DINNER' ? 'Dinner' : 'Lunch';
  return {
    id: String(raw['id'] ?? ''),
    date: String(raw['mealDate'] ?? ''),
    meal,
    rating: Number(raw['rating'] ?? 5),
    comment: (raw['comment'] as string | null) ?? null,
    createdAt: String(raw['createdAt'] ?? ''),
  };
}

const ORDERED_DAYS: readonly [string, MessMenuDay['dayOfWeek']][] = [
  ['MONDAY', 'Monday'],
  ['TUESDAY', 'Tuesday'],
  ['WEDNESDAY', 'Wednesday'],
  ['THURSDAY', 'Thursday'],
  ['FRIDAY', 'Friday'],
  ['SATURDAY', 'Saturday'],
  ['SUNDAY', 'Sunday'],
];

export function mapMessMenuDtoToOverview(
  menuRaw: Record<string, unknown>,
  feedbackRaw: readonly Record<string, unknown>[] = [],
): MessMenuOverview {
  if ('timings' in menuRaw && Array.isArray(menuRaw['weeklyMenu'])) {
    return menuRaw as unknown as MessMenuOverview;
  }
  const weeklyMap = asRecord(menuRaw['weeklyMenu']);
  const slotTimings = new Map<MealSlot, string>();

  const weeklyMenu: MessMenuDay[] = ORDERED_DAYS.map(([apiDay, uiDay]) => {
    const slots = asArray(weeklyMap[apiDay]);
    const readSlot = (slotKey: 'BREAKFAST' | 'LUNCH' | 'DINNER', label: MealSlot): string => {
      const found = slots.find((s) => String(s['mealType'] ?? '').toUpperCase() === slotKey);
      if (found && !slotTimings.has(label) && found['startTime'] && found['endTime']) {
        slotTimings.set(label, `${String(found['startTime'])} – ${String(found['endTime'])}`);
      }
      const items = Array.isArray(found?.['items']) ? (found['items'] as string[]) : [];
      return items.length > 0 ? items.join(', ') : 'Not published';
    };

    return {
      dayOfWeek: uiDay,
      breakfast: readSlot('BREAKFAST', 'Breakfast'),
      lunch: readSlot('LUNCH', 'Lunch'),
      dinner: readSlot('DINNER', 'Dinner'),
    };
  });

  const timings: MessMealTiming[] = [
    { meal: 'Breakfast', timeRangeLabel: slotTimings.get('Breakfast') ?? '07:30 – 09:00' },
    { meal: 'Lunch', timeRangeLabel: slotTimings.get('Lunch') ?? '13:00 – 14:30' },
    { meal: 'Dinner', timeRangeLabel: slotTimings.get('Dinner') ?? '20:00 – 21:30' },
  ];

  return {
    timings,
    weeklyMenu,
    myFeedback: feedbackRaw.map(mapMessFeedbackDtoToRecord),
  };
}

// ---------------------------------------------------------------------------
// Contract 07: Announcements
// ---------------------------------------------------------------------------

export function mapAnnouncementDtoToStudent(raw: Record<string, unknown>): StudentAnnouncement {
  if ('authorName' in raw && 'important' in raw && 'read' in raw) {
    return raw as unknown as StudentAnnouncement;
  }
  const hostel = raw['hostel'] ? asRecord(raw['hostel']) : null;
  const author = raw['publishedBy'] ? asRecord(raw['publishedBy']) : null;
  const priorityUpper = String(raw['priority'] ?? 'NORMAL').toUpperCase();
  return {
    id: String(raw['id'] ?? ''),
    title: String(raw['title'] ?? ''),
    body: String(raw['body'] ?? ''),
    scope: String(raw['scope'] ?? '').toUpperCase() === 'UNIVERSITY_WIDE' ? 'university' : 'hostel',
    hostelName: hostel ? String(hostel['name'] ?? '') : null,
    important: priorityUpper === 'IMPORTANT' || priorityUpper === 'URGENT',
    publishedAt: String(raw['publishedAt'] ?? ''),
    expiresAt: (raw['expiresAt'] as string | null) ?? null,
    authorName: author ? String(author['fullName'] ?? '') : 'Hostel Administration',
    read: false,
  };
}

export function mapAnnouncementDtoToManaged(
  raw: Record<string, unknown>,
  editable = true,
): ManagedAnnouncement {
  if ('publishAt' in raw && 'state' in raw && 'authorName' in raw) {
    return raw as unknown as ManagedAnnouncement;
  }
  const hostel = raw['hostel'] ? asRecord(raw['hostel']) : null;
  const author = raw['publishedBy'] ? asRecord(raw['publishedBy']) : null;
  const priorityUpper = String(raw['priority'] ?? 'NORMAL').toUpperCase();
  const expiresAt = (raw['expiresAt'] as string | null) ?? null;
  const isExpired = Boolean(expiresAt && Date.parse(expiresAt) < Date.now()) || raw['isActive'] === false;

  return {
    id: String(raw['id'] ?? ''),
    title: String(raw['title'] ?? ''),
    body: String(raw['body'] ?? ''),
    scope: String(raw['scope'] ?? '').toUpperCase() === 'UNIVERSITY_WIDE' ? 'university' : 'hostel',
    hostelId: hostel ? String(hostel['id'] ?? '') : null,
    hostelName: hostel ? String(hostel['name'] ?? '') : null,
    important: priorityUpper === 'IMPORTANT' || priorityUpper === 'URGENT',
    publishAt: String(raw['publishedAt'] ?? ''),
    expiresAt,
    authorName: author ? String(author['fullName'] ?? '') : 'Hostel Administration',
    state: isExpired ? 'Expired' : 'Published',
    editable,
  };
}

// ---------------------------------------------------------------------------
// Contract 09: Student Directory, Staff CRUD, Hostel Activity & Config
// ---------------------------------------------------------------------------

function mapAccountStatusToUi(raw: unknown): StaffAccountStatus {
  switch (String(raw ?? '').toUpperCase()) {
    case 'SUSPENDED':
      return 'suspended';
    case 'INACTIVE':
      return 'inactive';
    default:
      return 'active';
  }
}

export function mapStudentDtoToAdminRecord(raw: Record<string, unknown>): AdminStudentRecord {
  if ('cmsId' in raw && 'fullName' in raw && 'gender' in raw && !('personal' in raw)) {
    return raw as unknown as AdminStudentRecord;
  }
  const personal = asRecord(raw['personal']);
  const academic = asRecord(raw['academic']);
  const hostel = raw['hostel'] ? asRecord(raw['hostel']) : null;
  const alloc = hostel?.['roomAllocation'] ? asRecord(hostel['roomAllocation']) : null;
  const genderUpper = String(personal['gender'] ?? '').toUpperCase();

  return {
    id: String(raw['id'] ?? ''),
    cmsId: String(personal['cmsId'] ?? ''),
    fullName: String(personal['fullName'] ?? ''),
    gender: genderUpper === 'FEMALE' ? 'F' : 'M',
    program: String(academic['degree'] ?? ''),
    semester: Number(academic['semester'] ?? 1),
    hostelId: hostel ? ((hostel['hostelId'] as string | null) ?? null) : null,
    hostelName: hostel ? ((hostel['hostelName'] as string | null) ?? null) : null,
    floor: alloc?.['floorNumber'] != null ? String(alloc['floorNumber']) : null,
    roomNumber: alloc ? ((alloc['roomNumber'] as string | null) ?? null) : null,
    bedLabel: alloc ? ((alloc['bedLabel'] as string | null) ?? null) : null,
    residencyStatus: mapResidencyStatus(String(raw['residencyStatus'] ?? '')),
    accountStatus: mapAccountStatusToUi(raw['accountStatus']),
    assignedOn: hostel ? ((hostel['joiningDate'] as string | null) ?? null) : null,
    allocatedOn: alloc ? ((alloc['allocatedAt'] as string | null) ?? null) : null,
    allocationHistory: [],
  };
}

export function mapStudentDtoToManagerSummary(raw: Record<string, unknown>): ManagerStudentSummary {
  if ('cmsId' in raw && 'fullName' in raw && !('personal' in raw)) {
    return raw as unknown as ManagerStudentSummary;
  }
  const personal = asRecord(raw['personal']);
  const academic = asRecord(raw['academic']);
  const hostel = raw['hostel'] ? asRecord(raw['hostel']) : null;
  const alloc = hostel?.['roomAllocation'] ? asRecord(hostel['roomAllocation']) : null;

  return {
    id: String(raw['id'] ?? ''),
    cmsId: String(personal['cmsId'] ?? ''),
    fullName: String(personal['fullName'] ?? ''),
    program: String(academic['degree'] ?? ''),
    semester: Number(academic['semester'] ?? 1),
    floor: alloc?.['floorNumber'] != null ? String(alloc['floorNumber']) : null,
    roomNumber: alloc ? ((alloc['roomNumber'] as string | null) ?? null) : null,
    bedLabel: alloc ? ((alloc['bedLabel'] as string | null) ?? null) : null,
    residencyStatus: mapResidencyStatus(String(raw['residencyStatus'] ?? '')),
  };
}

export function mapStaffDtoToAdminRecord(raw: Record<string, unknown>): AdminStaffRecord {
  if ('username' in raw && 'roleTitle' in raw && !('identifier' in raw)) {
    return raw as unknown as AdminStaffRecord;
  }
  const staffTitleUpper = String(raw['staffTitle'] ?? '').toUpperCase();
  const isCaretaker = staffTitleUpper === 'CARETAKER';
  const assignedHostel = raw['assignedHostel'] ? asRecord(raw['assignedHostel']) : null;

  return {
    id: String(raw['id'] ?? ''),
    fullName: String(raw['fullName'] ?? ''),
    username: String(raw['identifier'] ?? ''),
    role: isCaretaker ? 'caretaker' : 'manager',
    roleTitle:
      staffTitleUpper === 'ADMIN'
        ? 'System Admin'
        : isCaretaker
          ? 'Caretaker'
          : 'Hostel Manager',
    assignedHostelId: (raw['assignedHostelId'] as string | null | undefined) ?? null,
    assignedHostelName: assignedHostel ? String(assignedHostel['name'] ?? '') : null,
    status: mapAccountStatusToUi(raw['status']),
    confidentialComplaintsAuthorized: raw['confidentialComplaintsAuthorized'] === true,
  };
}

export function mapAuditLogDtoToManagerActivity(raw: Record<string, unknown>): ManagerActivityEntry {
  const actionStr = String(raw['action'] ?? '');
  const entityType = String(raw['entityType'] ?? '');
  const entityId = raw['entityId'] ? String(raw['entityId']).slice(0, 8) : '';
  const reason = raw['reason'] ? String(raw['reason']) : null;
  return {
    id: String(raw['id'] ?? ''),
    timestamp: String(raw['createdAt'] ?? ''),
    actorName: String(raw['actorName'] ?? raw['actorIdentifier'] ?? 'System'),
    actorRole: formatContractEnumLabel(String(raw['actorRole'] ?? '')),
    action: formatContractEnumLabel(actionStr),
    recordRef: entityId ? `${entityType} (${entityId})` : entityType,
    nextStep: reason,
    resultLabel: formatContractEnumLabel(String(raw['result'] ?? 'SUCCESS')),
  };
}

export function mapFullSystemConfigToOverview(params: {
  attendance: Record<string, unknown>;
  session?: Record<string, unknown> | null;
  notifications?: Record<string, unknown> | null;
  adminStaff?: readonly Record<string, unknown>[];
  hostelsCount?: number;
  messConfig?: Record<string, unknown> | null;
}): AdminSystemConfigOverview {
  const base = mapSystemConfigDtoToOverview(params.attendance);
  const sess = params.session ?? {};
  const notif = params.notifications ?? {};
  const mess = params.messConfig ?? {};
  const admins = params.adminStaff ?? [];

  const adminPermissions: AdminAccountPermissionRow[] = admins.map((u) => ({
    adminUserId: String(u['id'] ?? ''),
    fullName: String(u['fullName'] ?? ''),
    username: String(u['identifier'] ?? u['username'] ?? ''),
    confidentialComplaintsAuthorized: u['confidentialComplaintsAuthorized'] === true,
  }));

  return {
    ...base,
    configuredHostelsCount: params.hostelsCount ?? base.configuredHostelsCount,
    billingSummary: mess['monthlyRatePkr']
      ? {
          currentRateLabel: `PKR ${String(mess['monthlyRatePkr'])}`,
          maxMessOffDaysPerMonth: Number(mess['maxMessOffDaysPerMonth'] ?? 12),
          issueDay: 1,
          dueDay: Number(mess['defaultDueDayOfMonth'] ?? 10),
          lateFinesFinalized: Array.isArray(mess['lateFineStages']) && mess['lateFineStages'].length > 0,
        }
      : base.billingSummary,
    academicSession: {
      name: String(sess['sessionName'] ?? base.academicSession.name),
      startDate: String(sess['startDate'] ?? base.academicSession.startDate),
      endDate: String(sess['endDate'] ?? base.academicSession.endDate),
      delayedClearanceDays: Number(
        sess['delayedClearanceDays'] ?? base.academicSession.delayedClearanceDays,
      ),
    },
    notifications: {
      inAppEnabled:
        typeof notif['inAppEnabled'] === 'boolean'
          ? notif['inAppEnabled']
          : base.notifications.inAppEnabled,
      emailEnabled:
        typeof notif['emailEnabled'] === 'boolean'
          ? notif['emailEnabled']
          : base.notifications.emailEnabled,
      smsEnabled:
        typeof notif['smsEnabled'] === 'boolean'
          ? notif['smsEnabled']
          : base.notifications.smsEnabled,
    },
    adminPermissions,
  };
}
