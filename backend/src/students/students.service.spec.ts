import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  Gender,
  ProfileScope,
  ResidencyStatus,
  RoomType,
  StaffTitle,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { User } from '../users/entities/user.entity';
import { toStudentProfileResponseDto } from './dto/student-profile.response.dto';
import { Student } from './entities/student.entity';
import { StudentsService } from './students.service';

describe('StudentsService', () => {
  let service: StudentsService;
  let studentRepo: { findOne: jest.Mock };
  let allocationRepo: { findOne: jest.Mock; find: jest.Mock };
  let userRepo: { find: jest.Mock };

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

  const makeAllocation = (
    overrides: Partial<RoomAllocation> = {},
  ): RoomAllocation =>
    ({
      id: 'alloc-1',
      studentId: studentAId,
      hostelId: hostelIdZak,
      hostel: {
        id: hostelIdZak,
        name: 'Zakariya Hostel',
        code: 'ZAK',
      },
      floorId: 'floor-1',
      floor: { floorNumber: 1, label: 'First Floor' },
      roomId: 'room-1',
      room: { roomNumber: '101', roomType: RoomType.DOUBLE },
      bedId: 'bed-1',
      bed: { bedLabel: 'A' },
      allocatedAt: new Date('2026-09-05T08:00:00.000Z'),
      releasedAt: null,
      isActive: true,
      releaseReason: null,
      remarks: 'Initial allocation',
      ...overrides,
    }) as RoomAllocation;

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
    allocationRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      find: jest.fn().mockResolvedValue([]),
    };
    userRepo = { find: jest.fn().mockResolvedValue([]) };
    const dataSource = {
      transaction: jest.fn(),
      getRepository: jest.fn(),
    };
    const auditService = { record: jest.fn().mockResolvedValue({}) };

    service = new StudentsService(
      studentRepo as any,
      allocationRepo as any,
      userRepo as any,
      dataSource as any,
      auditService as any,
    );
  });

  describe('toStudentProfileResponseDto', () => {
    it('maps Student entity with active RoomAllocation without exposing passwordHash (FULL scope)', () => {
      const dto = toStudentProfileResponseDto(makeStudent(), makeAllocation());

      expect(dto.profileScope).toBe(ProfileScope.FULL);
      expect(dto.personal.dateOfBirth).toBe('2004-05-14');
      expect(dto.contact.permanentAddress).toBe('House 12, Lahore');
      expect(dto.contact.presentAddress).toBe('Zakariya Hostel, NUST');
      expect(dto.hostel.roomAllocation).toEqual({
        allocationId: 'alloc-1',
        floorNumber: 1,
        floorLabel: 'First Floor',
        roomNumber: '101',
        roomType: RoomType.DOUBLE,
        bedLabel: 'A',
        allocatedAt: '2026-09-05T08:00:00.000Z',
      });
      expect(JSON.stringify(dto)).not.toContain('passwordHash');
    });

    it('projects OPERATIONAL scope without dateOfBirth, permanentAddress, or presentAddress', () => {
      const dto = toStudentProfileResponseDto(
        makeStudent(),
        makeAllocation(),
        ProfileScope.OPERATIONAL,
      );

      expect(dto.profileScope).toBe(ProfileScope.OPERATIONAL);
      expect(dto.personal).toEqual({
        fullName: 'Ahmed Raza',
        cmsId: '401001',
        photoUrl: null,
        gender: Gender.MALE,
      });
      expect('dateOfBirth' in dto.personal).toBe(false);
      expect(dto.contact).toEqual({
        phone: '+92-300-0000001',
        email: 'ahmed.raza@example.edu.pk',
      });
      expect('permanentAddress' in dto.contact).toBe(false);
      expect('presentAddress' in dto.contact).toBe(false);
      expect(dto.academic).toBeDefined();
      expect(dto.guardian).toBeDefined();
      expect(dto.hostel.roomAllocation?.roomNumber).toBe('101');
    });

    it('keeps roomAllocation null when PENDING_ALLOCATION or hostel unassigned', () => {
      const dto = toStudentProfileResponseDto(
        makeStudent({
          hostelId: null,
          hostel: null,
          joiningDate: null,
          residencyStatus: ResidencyStatus.PENDING_ALLOCATION,
        }),
        makeAllocation(),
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
    it('returns mapped profile with roomAllocation for active student', async () => {
      studentRepo.findOne.mockResolvedValue(makeStudent());
      allocationRepo.findOne.mockResolvedValue(makeAllocation());

      const dto = await service.getMyProfile(makeActor());
      expect(dto.id).toBe(studentAId);
      expect(dto.hostel.roomAllocation?.roomNumber).toBe('101');
    });

    it('throws STUDENT_PROFILE_NOT_FOUND when no profile exists', async () => {
      studentRepo.findOne.mockResolvedValue(null);

      await expect(service.getMyProfile(makeActor())).rejects.toMatchObject({
        response: { code: 'STUDENT_PROFILE_NOT_FOUND' },
      });
    });
  });

  describe('getMyRoom', () => {
    it('returns currentAllocation=null when PENDING_ALLOCATION along with manager contacts and history', async () => {
      studentRepo.findOne.mockResolvedValue(
        makeStudent({ residencyStatus: ResidencyStatus.PENDING_ALLOCATION }),
      );
      allocationRepo.find.mockResolvedValueOnce([
        makeAllocation({
          isActive: false,
          releasedAt: new Date('2026-09-10T00:00:00.000Z'),
          releaseReason: 'HOSTEL_TRANSFER',
        }),
      ]);
      userRepo.find.mockResolvedValueOnce([
        {
          fullName: 'Zakariya Hostel Manager',
          staffTitle: StaffTitle.MANAGER,
          phone: '+92-300-0000101',
          email: 'mgr.zakariya@example.edu.pk',
        },
      ]);

      const room = await service.getMyRoom(makeActor());
      expect(room.currentAllocation).toBeNull();
      expect(room.managerContacts).toHaveLength(1);
      expect(room.allocationHistory).toHaveLength(1);
      expect(room.allocationHistory[0].releaseReason).toBe('HOSTEL_TRANSFER');
    });

    it('returns currentAllocation, roommates, and managerContacts when ACTIVE', async () => {
      studentRepo.findOne.mockResolvedValue(makeStudent());
      allocationRepo.find
        .mockResolvedValueOnce([makeAllocation()])
        .mockResolvedValueOnce([
          {
            studentId: 'roommate-1',
            student: { cmsId: '401009', user: { fullName: 'Usman Ali' } },
            bed: { bedLabel: 'B' },
          },
        ]);
      userRepo.find.mockResolvedValueOnce([
        {
          fullName: 'Zakariya Hostel Manager',
          staffTitle: StaffTitle.MANAGER,
          phone: '+92-300-0000101',
          email: 'mgr.zakariya@example.edu.pk',
        },
      ]);

      const room = await service.getMyRoom(makeActor());
      expect(room.currentAllocation).toEqual({
        allocationId: 'alloc-1',
        floorNumber: 1,
        floorLabel: 'First Floor',
        roomNumber: '101',
        roomType: RoomType.DOUBLE,
        bedLabel: 'A',
        allocatedAt: '2026-09-05T08:00:00.000Z',
        remarks: 'Initial allocation',
        roommates: [
          {
            studentId: 'roommate-1',
            cmsId: '401009',
            fullName: 'Usman Ali',
            bedLabel: 'B',
          },
        ],
      });
      expect(JSON.stringify(room)).not.toContain('passwordHash');
    });
  });

  describe('getStudentById', () => {
    it('allows STUDENT to access own studentId with FULL scope', async () => {
      studentRepo.findOne.mockResolvedValue(makeStudent());
      const dto = await service.getStudentById(studentAId, makeActor());
      expect(dto.id).toBe(studentAId);
      expect(dto.profileScope).toBe(ProfileScope.FULL);
      expect(dto.personal.dateOfBirth).toBe('2004-05-14');
    });

    it('immediately throws FORBIDDEN for STUDENT accessing another studentId without querying DB', async () => {
      await expect(
        service.getStudentById(studentBId, makeActor()),
      ).rejects.toThrow(ForbiddenException);
      expect(studentRepo.findOne).not.toHaveBeenCalled();

      await expect(
        service.getStudentById(studentAId, makeActor({ studentId: null })),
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
      expect(ownHostelDto.profileScope).toBe(ProfileScope.OPERATIONAL);
      expect('dateOfBirth' in ownHostelDto.personal).toBe(false);
      expect('permanentAddress' in ownHostelDto.contact).toBe(false);
      expect('presentAddress' in ownHostelDto.contact).toBe(false);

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
      expect(dto.profileScope).toBe(ProfileScope.FULL);
      expect(dto.personal.dateOfBirth).toBe('2004-05-14');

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
