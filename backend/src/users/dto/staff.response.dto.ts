import {
  AccountStatus,
  StaffTitle,
  UserRole,
} from '../../common/constants/enums';
import { User } from '../entities/user.entity';

export interface StaffAccountResponseDto {
  id: string;
  identifier: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  role: UserRole;
  staffTitle: StaffTitle | null;
  assignedHostelId: string | null;
  assignedHostel: {
    id: string;
    name: string;
    code: string;
  } | null;
  status: AccountStatus;
  confidentialComplaintsAuthorized: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toStaffAccountResponseDto(user: User): StaffAccountResponseDto {
  return {
    id: user.id,
    identifier: user.identifier,
    fullName: user.fullName,
    phone: user.phone ?? null,
    email: user.email ?? null,
    role: user.role,
    staffTitle: user.staffTitle ?? null,
    assignedHostelId: user.assignedHostelId ?? null,
    assignedHostel: user.assignedHostel
      ? {
          id: user.assignedHostel.id,
          name: user.assignedHostel.name,
          code: user.assignedHostel.code,
        }
      : null,
    status: user.status,
    confidentialComplaintsAuthorized:
      user.role === UserRole.SYSTEM_ADMIN
        ? Boolean(user.confidentialComplaintsAuthorized)
        : false,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}
