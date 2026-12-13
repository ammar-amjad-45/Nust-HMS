import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import {
  AccountStatus,
  ProfileScope,
  ResidencyStatus,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { User } from '../users/entities/user.entity';
import {
  StudentProfileResponseDto,
  toStudentProfileResponseDto,
} from './dto/student-profile.response.dto';
import {
  HostelManagerContactDto,
  StudentAllocationHistoryItemDto,
  StudentCurrentAllocationDto,
  StudentRoomResponseDto,
} from './dto/student-room.response.dto';
import { Student } from './entities/student.entity';

@Injectable()
export class StudentsService {
  constructor(
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    @InjectRepository(RoomAllocation)
    private readonly allocationRepo: Repository<RoomAllocation>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  async getMyProfile(
    currentUser: AuthenticatedUser,
  ): Promise<StudentProfileResponseDto> {
    const student = await this.studentRepo.findOne({
      where: { userId: currentUser.sub },
      relations: { user: true, hostel: true },
    });

    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    return this.buildStudentProfileDto(student, ProfileScope.FULL);
  }

  async getMyRoom(
    currentUser: AuthenticatedUser,
  ): Promise<StudentRoomResponseDto> {
    const student = await this.studentRepo.findOne({
      where: { userId: currentUser.sub },
      relations: { hostel: true },
    });

    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    const allAllocations = await this.allocationRepo.find({
      where: { studentId: student.id },
      relations: { hostel: true, floor: true, room: true, bed: true },
      order: { allocatedAt: 'DESC' },
    });

    const activeAllocation = allAllocations.find((a) => a.isActive) ?? null;

    let currentAllocation: StudentCurrentAllocationDto | null = null;
    if (
      activeAllocation &&
      student.residencyStatus !== ResidencyStatus.PENDING_ALLOCATION &&
      activeAllocation.room
    ) {
      const roommateAllocations = await this.allocationRepo.find({
        where: {
          roomId: activeAllocation.roomId,
          isActive: true,
          studentId: Not(student.id),
        },
        relations: { student: { user: true }, bed: true },
      });

      const roommates = roommateAllocations
        .map((alloc) => ({
          studentId: alloc.studentId,
          cmsId: alloc.student?.cmsId ?? '',
          fullName: alloc.student?.user?.fullName ?? '',
          bedLabel: alloc.bed?.bedLabel ?? '',
        }))
        .sort((a, b) => a.bedLabel.localeCompare(b.bedLabel));

      currentAllocation = {
        allocationId: activeAllocation.id,
        floorNumber: activeAllocation.floor?.floorNumber ?? 0,
        floorLabel: activeAllocation.floor?.label ?? '',
        roomNumber: activeAllocation.room.roomNumber,
        roomType: activeAllocation.room.roomType,
        bedLabel: activeAllocation.bed?.bedLabel ?? '',
        allocatedAt: activeAllocation.allocatedAt.toISOString(),
        remarks: activeAllocation.remarks ?? null,
        roommates,
      };
    }

    let managerContacts: HostelManagerContactDto[] = [];
    if (student.hostelId) {
      const managers = await this.userRepo.find({
        where: {
          role: UserRole.HOSTEL_MANAGER,
          assignedHostelId: student.hostelId,
          status: AccountStatus.ACTIVE,
        },
        select: {
          fullName: true,
          staffTitle: true,
          phone: true,
          email: true,
        },
        order: { staffTitle: 'ASC', fullName: 'ASC' },
      });

      managerContacts = managers.map((mgr) => ({
        fullName: mgr.fullName,
        staffTitle: mgr.staffTitle ?? null,
        phone: mgr.phone ?? null,
        email: mgr.email ?? null,
      }));
    }

    const allocationHistory: StudentAllocationHistoryItemDto[] = allAllocations
      .filter((a) => !a.isActive)
      .map((a) => ({
        allocationId: a.id,
        hostelName: a.hostel?.name ?? null,
        hostelCode: a.hostel?.code ?? null,
        floorNumber: a.floor?.floorNumber ?? null,
        roomNumber: a.room?.roomNumber ?? null,
        bedLabel: a.bed?.bedLabel ?? null,
        allocatedAt: a.allocatedAt.toISOString(),
        releasedAt: a.releasedAt ? a.releasedAt.toISOString() : null,
        isActive: a.isActive,
        releaseReason: a.releaseReason ?? null,
      }));

    return {
      residencyStatus: student.residencyStatus,
      hostel: student.hostel
        ? {
            hostelId: student.hostel.id,
            hostelName: student.hostel.name,
            hostelCode: student.hostel.code,
            joiningDate: student.joiningDate ?? null,
          }
        : null,
      currentAllocation,
      managerContacts,
      allocationHistory,
    };
  }

  async getStudentById(
    studentId: string,
    currentUser: AuthenticatedUser,
  ): Promise<StudentProfileResponseDto> {
    switch (currentUser.role) {
      case UserRole.STUDENT: {
        if (!currentUser.studentId || studentId !== currentUser.studentId) {
          throw new ForbiddenException({
            message: 'You do not have permission to access this student record',
            code: 'FORBIDDEN',
          });
        }
        const student = await this.findStudentByIdOrThrow(studentId);
        return this.buildStudentProfileDto(student, ProfileScope.FULL);
      }

      case UserRole.HOSTEL_MANAGER: {
        if (!currentUser.assignedHostelId) {
          throw new ForbiddenException({
            message: 'No hostel assigned to this staff account',
            code: 'FORBIDDEN',
          });
        }
        const student = await this.findStudentByIdOrThrow(studentId);
        if (student.hostelId !== currentUser.assignedHostelId) {
          throw new ForbiddenException({
            message: 'You can only access students in your assigned hostel',
            code: 'FORBIDDEN',
          });
        }
        return this.buildStudentProfileDto(student, ProfileScope.OPERATIONAL);
      }

      case UserRole.SYSTEM_ADMIN: {
        const student = await this.findStudentByIdOrThrow(studentId);
        return this.buildStudentProfileDto(student, ProfileScope.FULL);
      }

      default: {
        throw new ForbiddenException({
          message: 'You do not have permission to access this resource',
          code: 'FORBIDDEN',
        });
      }
    }
  }

  private async buildStudentProfileDto(
    student: Student,
    scope: ProfileScope = ProfileScope.FULL,
  ): Promise<StudentProfileResponseDto> {
    let activeAllocation: RoomAllocation | null = null;
    if (student.residencyStatus !== ResidencyStatus.PENDING_ALLOCATION) {
      activeAllocation = await this.allocationRepo.findOne({
        where: { studentId: student.id, isActive: true },
        relations: { floor: true, room: true, bed: true },
      });
    }

    return toStudentProfileResponseDto(student, activeAllocation, scope);
  }

  private async findStudentByIdOrThrow(studentId: string): Promise<Student> {
    const student = await this.studentRepo.findOne({
      where: { id: studentId },
      relations: { user: true, hostel: true },
    });

    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    return student;
  }
}
