export type UserRole = 'student' | 'manager' | 'caretaker' | 'admin';

export type PortalType = 'student' | 'manager' | 'admin';

export interface PaginationMeta {
  readonly page?: number;
  readonly pageSize?: number;
  readonly total?: number;
  readonly totalPages?: number;
  readonly [key: string]: unknown;
}

export interface ApiResponse<T> {
  readonly success: true;
  readonly message: string;
  readonly data: T;
  readonly meta?: PaginationMeta;
}

export interface ApiErrorDetails {
  readonly code?: string;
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
 * Optional fields (`hostelName`, `confidentialComplaintsAuthorized`) are populated
 * only when supplied by the backend and never fabricated client-side.
 */
export interface AuthUser {
  readonly id: string;
  readonly username: string;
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

export function resolvePortalForUser(user: AuthUser): PortalType {
  if (user.portal === 'student' || user.portal === 'manager' || user.portal === 'admin') {
    return user.portal;
  }
  return portalForRole(user.role);
}
