import { StaffTitle, UserRole } from '../constants/enums';

export interface AuthenticatedUser {
  sub: string;
  identifier: string;
  role: UserRole;
  staffTitle: StaffTitle | null;
  assignedHostelId: string | null;
  studentId: string | null;
  confidentialComplaintsAuthorized?: boolean;
}
