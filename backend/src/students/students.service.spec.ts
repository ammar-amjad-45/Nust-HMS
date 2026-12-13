import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  Gender,
  ResidencyStatus,
  StaffTitle,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { User } from '../users/entities/user.entity';
import { toStudentProfileResponseDto } from './dto/student-profile.response.dto';
import { Student } from './entities/student.entity';
import { StudentsService } from './students.service';

describe('StudentsService', () => {
  let service: StudentsService;
  let studentRepo: { findOne: jest.Mock };

  const hostelIdZak = '11111111-1111-4111-8111-111111111111';
  const hostelIdHaj = '22222222-2222-4222-8222-222222222222';
  const studentAId = '33333333-3333-4333-8333-333333333333';
  const studentBId = '44444444-4444-4444-8444-444444444444';
  const userAId = '55555555-5555-4555-8555-555555555555';

  const makeStudent = (overrides: Partial<Student> = {}): Student => {
    const createdAt = new Date('2026-09-01T10:00:00.000Z');
    const updatedAt = new Date('2026-09-02T12:00:00.000Z');

    return {
      id: studentAId,
      userId: userAId,
      user: {
        id: userAId,
        identifier: '401001',
        fullName: 'Ahmed Raza',
        passwordHash: '$2b$12$secret_should_never_leak',
        role: UserRole.STUDENT,
      } as User,
      hostelId: hostelIdZak,
      hostel: {
        id: hostelIdZak,
        name: 'Zakariya Hostel',
        code: 'ZAK',
        genderType: Gender.MALE,
        isActive: true,
      } as Hostel,
      cmsId: '401001',
      photoUrl: null,
      dateOfBirth: '2004-05-14',
      gender: Gender.MALE,
      school: 'SEECS',
      department: 'Computer Science',
      degree: 'BS Computer Science',
      semester: 6,
      phone: '+92-300-0000001',
      email: 'ahmed.raza@example.edu.pk',
      permanentAddress: 'House 12, Lahore',
      presentAddress: 'Zakariya Hostel, NUST',
      guardianName: 'Tariq Raza',
      guardianContact: '+92-300-0000002',
      guardianRelationship: 'Father',
      residencyStatus: ResidencyStatus.ACTIVE,
      joiningDate: '2024-09-01',
      createdAt,
      updatedAt,
      deletedAt: null,
      ...overrides,
    } as Student;
  };

  const makeActor = (
    overrides: Partial<AuthenticatedUser> = {},
  ): AuthenticatedUser => ({
    sub: userAId,
    identifier: '401001',
    role: UserRole.STUDENT,
    staffTitle: null,
    assignedHostelId: hostelIdZak,
    studentId: studentAId,
    ...overrides,
  });

  beforeEach(() => {
    studentRepo = { findOne: jest.fn() };
    service = new StudentsService(studentRepo as any);
  });

  describe('toStudentProfileResponseDto', () => {
    it('maps Student entity to contract response DTO without exposing passwordHash', () => {
      const dto = toStudentProfileResponseDto(makeStudent());

      expect(dto).toEqual({
        id: studentAId,
        userId: userAId,
        residencyStatus: ResidencyStatus.ACTIVE,
        personal: {
          fullName: 'Ahmed Raza',
          cmsId: '401001',
          photoUrl: null,
          dateOfBirth: '2004-05-14',
          gender: Gender.MALE,
        },
        academic: {
          school: 'SEECS',
          department: 'Computer Science',
          degree: 'BS Computer Science',
          semester: 6,
        },
        contact: {
          phone: '+92-300-0000001',
          email: 'ahmed.raza@example.edu.pk',
          permanentAddress: 'House 12, Lahore',
          presentAddress: 'Zakariya Hostel, NUST',
        },
        guardian: {
          name: 'Tariq Raza',
          contactNumber: '+92-300-0000002',
          relationship: 'Father',
        },
        hostel: {
          hostelId: hostelIdZak,
          hostelName: 'Zakariya Hostel',
          hostelCode: 'ZAK',
          joiningDate: '2024-09-01',
          roomAllocation: null,
        },
        createdAt: '2026-09-01T10:00:00.000Z',
        updatedAt: '2026-09-02T12:00:00.000Z',
      });
      expect(JSON.stringify(dto)).not.toContain('passwordHash');
    });

    it('handles nullable hostel safely', () => {
      const dto = toStudentProfileResponseDto(
        makeStudent({
          hostelId: null,
          hostel: null,
          joiningDate: null,
          residencyStatus: ResidencyStatus.PENDING_ALLOCATION,
        }),
      );

      expect(dto.hostel).toEqual({
        hostelId: null,
        hostelName: null,
        hostelCode: null,
        joiningDate: null,
        roomAllocation: null,
      });
    });
  });

  describe('getMyProfile', () => {
    it('returns mapped profile for authenticated student', async () => {
      studentRepo.findOne.mockResolvedValue(makeStudent());

      const dto = await service.getMyProfile(makeActor());
      expect(dto.id).toBe(studentAId);
      expect(studentRepo.findOne).toHaveBeenCalledWith({
        where: { userId: userAId },
        relations: { user: true, hostel: true },
      });
    });

    it('throws STUDENT_PROFILE_NOT_FOUND when no profile exists', async () => {
      studentRepo.findOne.mockResolvedValue(null);

      await expect(service.getMyProfile(makeActor())).rejects.toMatchObject({
        response: { code: 'STUDENT_PROFILE_NOT_FOUND' },
      });
    });
  });

  describe('getStudentById', () => {
    it('allows STUDENT to access own studentId', async () => {
      studentRepo.findOne.mockResolvedValue(makeStudent());
      const dto = await service.getStudentById(studentAId, makeActor());
      expect(dto.id).toBe(studentAId);
    });

    it('immediately throws FORBIDDEN for STUDENT accessing another studentId without querying DB', async () => {
      await expect(
        service.getStudentById(studentBId, makeActor()),
      ).rejects.toThrow(ForbiddenException);
      expect(studentRepo.findOne).not.toHaveBeenCalled();

      await expect(
        service.getStudentById(
          studentAId,
          makeActor({ studentId: null }),
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(studentRepo.findOne).not.toHaveBeenCalled();
    });

    it('enforces hostel scoping for HOSTEL_MANAGER', async () => {
      const manager = makeActor({
        sub: 'mgr-1',
        identifier: 'mgr.zakariya',
        role: UserRole.HOSTEL_MANAGER,
        staffTitle: StaffTitle.MANAGER,
        assignedHostelId: hostelIdZak,
        studentId: null,
      });

      studentRepo.findOne.mockResolvedValueOnce(makeStudent());
      const ownHostelDto = await service.getStudentById(studentAId, manager);
      expect(ownHostelDto.id).toBe(studentAId);

      studentRepo.findOne.mockResolvedValueOnce(
        makeStudent({ id: studentBId, hostelId: hostelIdHaj }),
      );
      await expect(
        service.getStudentById(studentBId, manager),
      ).rejects.toMatchObject({ response: { code: 'FORBIDDEN' } });

      studentRepo.findOne.mockResolvedValueOnce(null);
      await expect(
        service.getStudentById(studentBId, manager),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.getStudentById(
          studentAId,
          makeActor({
            role: UserRole.HOSTEL_MANAGER,
            assignedHostelId: null,
            studentId: null,
          }),
        ),
      ).rejects.toMatchObject({ response: { code: 'FORBIDDEN' } });
    });

    it('allows SYSTEM_ADMIN university-wide access and throws 404 when missing', async () => {
      const admin = makeActor({
        sub: 'admin-1',
        identifier: 'admin.hms',
        role: UserRole.SYSTEM_ADMIN,
        staffTitle: StaffTitle.ADMIN,
        assignedHostelId: null,
        studentId: null,
      });

      studentRepo.findOne.mockResolvedValueOnce(
        makeStudent({ id: studentBId, hostelId: hostelIdHaj }),
      );
      const dto = await service.getStudentById(studentBId, admin);
      expect(dto.id).toBe(studentBId);

      studentRepo.findOne.mockResolvedValueOnce(null);
      await expect(
        service.getStudentById(studentBId, admin),
      ).rejects.toMatchObject({
        response: { code: 'STUDENT_PROFILE_NOT_FOUND' },
      });
    });

    it('throws FORBIDDEN for unrecognized roles', async () => {
      await expect(
        service.getStudentById(
          studentAId,
          makeActor({ role: 'UNKNOWN' as UserRole }),
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
