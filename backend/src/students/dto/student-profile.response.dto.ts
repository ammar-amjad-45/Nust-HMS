import { Gender, ResidencyStatus } from '../../common/constants/enums';
import { Student } from '../entities/student.entity';

export interface StudentPersonalDto {
  fullName: string;
  cmsId: string;
  photoUrl: string | null;
  dateOfBirth: string | null;
  gender: Gender;
}

export interface StudentAcademicDto {
  school: string;
  department: string;
  degree: string;
  semester: number;
}

export interface StudentContactDto {
  phone: string;
  email: string;
  permanentAddress: string;
  presentAddress: string;
}

export interface StudentGuardianDto {
  name: string;
  contactNumber: string;
  relationship: string;
}

export interface StudentHostelDto {
  hostelId: string | null;
  hostelName: string | null;
  hostelCode: string | null;
  joiningDate: string | null;
  roomAllocation: null;
}

export interface StudentProfileResponseDto {
  id: string;
  userId: string;
  residencyStatus: ResidencyStatus;
  personal: StudentPersonalDto;
  academic: StudentAcademicDto;
  contact: StudentContactDto;
  guardian: StudentGuardianDto;
  hostel: StudentHostelDto;
  createdAt: string;
  updatedAt: string;
}

export function toStudentProfileResponseDto(
  student: Student,
): StudentProfileResponseDto {
  return {
    id: student.id,
    userId: student.userId,
    residencyStatus: student.residencyStatus,
    personal: {
      fullName: student.user?.fullName ?? '',
      cmsId: student.cmsId,
      photoUrl: student.photoUrl ?? null,
      dateOfBirth: student.dateOfBirth ?? null,
      gender: student.gender,
    },
    academic: {
      school: student.school,
      department: student.department,
      degree: student.degree,
      semester: student.semester,
    },
    contact: {
      phone: student.phone,
      email: student.email,
      permanentAddress: student.permanentAddress,
      presentAddress: student.presentAddress,
    },
    guardian: {
      name: student.guardianName,
      contactNumber: student.guardianContact,
      relationship: student.guardianRelationship,
    },
    hostel: {
      hostelId: student.hostel?.id ?? null,
      hostelName: student.hostel?.name ?? null,
      hostelCode: student.hostel?.code ?? null,
      joiningDate: student.joiningDate ?? null,
      roomAllocation: null,
    },
    createdAt: student.createdAt.toISOString(),
    updatedAt: student.updatedAt.toISOString(),
  };
}
