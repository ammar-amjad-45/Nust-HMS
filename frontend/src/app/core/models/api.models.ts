export type UserRole = 'student' | 'manager' | 'caretaker' | 'admin';

export type PortalType = 'student' | 'manager' | 'admin';

export interface PaginationMeta {
  readonly page?: number;
  readonly limit?: number;
  readonly totalItems?: number;
  readonly totalPages?: number;
  /** Backwards-compatible aliases if any legacy consumer reads them. */
  readonly pageSize?: number;
  readonly total?: number;
  readonly [key: string]: unknown;
}

export interface ApiResponse<T> {
  readonly success: true;
  readonly message: string;
  readonly data: T;
  readonly meta?: PaginationMeta;
}

export interface ApiValidationDetail {
  readonly field?: string;
  readonly message: string;
}

export interface ApiErrorDetails {
  readonly code?: string;
  readonly details?: readonly ApiValidationDetail[];
  readonly fieldErrors?: Readonly<Record<string, string>>;
  readonly [key: string]: unknown;
}

export interface ApiErrorResponse {
  readonly success: false;
  readonly message: string;
  readonly error?: ApiErrorDetails;
  readonly statusCode?: number;
}

/**
 * Authenticated user shape aligned to Backend Contract 01.
 * Normalizes both Contract 01 uppercase backend DTO payloads (`identifier`,
 * `STUDENT`/`HOSTEL_MANAGER`/`SYSTEM_ADMIN`, `portal: STUDENT/MANAGER/ADMIN`)
 * and normalized frontend shapes.
 */
export interface AuthUser {
  readonly id: string;
  readonly username: string;
  readonly identifier?: string;
  readonly fullName: string;
  readonly role: UserRole;
  readonly portal?: PortalType;
  readonly studentId?: string | null;
  readonly assignedHostelId?: string | null;
  readonly staffTitle?: string | null;
  readonly hostelName?: string | null;
  readonly confidentialComplaintsAuthorized?: boolean;
}

export function portalForRole(role: UserRole): PortalType {
  return role === 'caretaker' ? 'manager' : role;
}

function normalizeUserRole(rawRole: unknown, staffTitle: unknown): UserRole {
  const upperRole = String(rawRole ?? '').trim().toUpperCase();
  const upperTitle = String(staffTitle ?? '').trim().toUpperCase();

  if (upperRole === 'STUDENT') {
    return 'student';
  }
  if (upperRole === 'SYSTEM_ADMIN' || upperRole === 'ADMIN') {
    return 'admin';
  }
  if (upperRole === 'CARETAKER' || upperTitle === 'CARETAKER') {
    return 'caretaker';
  }
  if (upperRole === 'HOSTEL_MANAGER' || upperRole === 'MANAGER') {
    return 'manager';
  }
  return 'student';
}

function normalizePortalType(rawPortal: unknown, fallbackRole: UserRole): PortalType {
  const lowerPortal = String(rawPortal ?? '').trim().toLowerCase();
  if (lowerPortal === 'student' || lowerPortal === 'manager' || lowerPortal === 'admin') {
    return lowerPortal;
  }
  return portalForRole(fallbackRole);
}

/**
 * Normalizes a Contract 01 backend user object (`identifier`, `STUDENT` / `HOSTEL_MANAGER` /
 * `SYSTEM_ADMIN`, uppercase `portal`) into the Angular `AuthUser` domain model.
 */
export function normalizeAuthUser(raw: unknown): AuthUser | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const role = normalizeUserRole(obj['role'], obj['staffTitle']);
  const portal = normalizePortalType(obj['portal'], role);
  const identifier =
    typeof obj['identifier'] === 'string' && obj['identifier'].trim().length > 0
      ? obj['identifier'].trim()
      : typeof obj['username'] === 'string'
        ? obj['username'].trim()
        : '';

  const confidentialFlag =
    role === 'admin'
      ? obj['confidentialComplaintsAuthorized'] === false
        ? false
        : true
      : obj['confidentialComplaintsAuthorized'] === true;

  return {
    id: String(obj['id'] ?? ''),
    username: identifier,
    identifier,
    fullName: String(obj['fullName'] ?? ''),
    role,
    portal,
    studentId: (obj['studentId'] as string | null | undefined) ?? null,
    assignedHostelId: (obj['assignedHostelId'] as string | null | undefined) ?? null,
    staffTitle: (obj['staffTitle'] as string | null | undefined) ?? null,
    hostelName: (obj['hostelName'] as string | null | undefined) ?? null,
    confidentialComplaintsAuthorized: confidentialFlag,
  };
}

export function normalizePaginationMeta(raw: unknown): PaginationMeta | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const page = typeof obj['page'] === 'number' ? obj['page'] : undefined;
  const limit =
    typeof obj['limit'] === 'number'
      ? obj['limit']
      : typeof obj['pageSize'] === 'number'
        ? obj['pageSize']
        : undefined;
  const totalItems =
    typeof obj['totalItems'] === 'number'
      ? obj['totalItems']
      : typeof obj['total'] === 'number'
        ? obj['total']
        : undefined;
  const totalPages = typeof obj['totalPages'] === 'number' ? obj['totalPages'] : undefined;

  return {
    ...obj,
    page,
    limit,
    totalItems,
    totalPages,
    pageSize: limit,
    total: totalItems,
  };
}

export function resolvePortalForUser(user: AuthUser): PortalType {
  return normalizePortalType(user.portal, normalizeUserRole(user.role, user.staffTitle));
}
