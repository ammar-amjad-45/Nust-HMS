import {
  GeoJsonPolygon,
} from '../models/admin.models';
import {
  AttendanceExceptionReason,
  MessInvoiceStatus,
  StudentAttendanceStatus,
  StudentProfile,
  StudentResidencyStatus,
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
    program: dto.academic.degree,
    semester: dto.academic.semester,
    phone: dto.contact.phone ?? '',
    email: dto.contact.email ?? '',
    homeAddress: dto.contact.permanentAddress ?? dto.contact.presentAddress ?? null,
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

export function mapInvoiceStatus(raw?: string | null): MessInvoiceStatus {
  switch (String(raw ?? '').toUpperCase()) {
    case 'PAID':
      return 'Paid';
    case 'PENDING_VERIFICATION':
      return 'Pending Verification';
    case 'OVERDUE':
      return 'Overdue';
    default:
      return 'Unpaid';
  }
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

// ---------------------------------------------------------------------------
// Contract 06 / 07 / 08: Generic Status Label Formatter
// ---------------------------------------------------------------------------

export function formatContractEnumLabel(raw?: string | null): string {
  if (!raw) return '—';
  return raw
    .toLowerCase()
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}
