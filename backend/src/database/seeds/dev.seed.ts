import * as bcrypt from 'bcryptjs';
import {
    AccountStatus,
    Gender,
    ResidencyStatus,
    StaffTitle,
    UserRole,
} from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { Student } from '../../students/entities/student.entity';
import { User } from '../../users/entities/user.entity';
import { AppDataSource } from '../data-source';

async function seed() {
    await AppDataSource.initialize();
    console.log('Connected to database for synthetic seeding...');

    const hostelRepo = AppDataSource.getRepository(Hostel);
    const userRepo = AppDataSource.getRepository(User);
    const studentRepo = AppDataSource.getRepository(Student);

    // 1. Seed Hostels (idempotent)
    const ensureHostel = async (name: string, code: string, genderType: Gender) => {
        let hostel = await hostelRepo.findOne({ where: { code } });
        if (!hostel) {
            hostel = hostelRepo.create({ name, code, genderType, isActive: true });
            hostel = await hostelRepo.save(hostel);
        }
        return hostel;
    };

    const zakariya = await ensureHostel('Zakariya Hostel', 'ZAK', Gender.MALE);
    const hajveri = await ensureHostel('Hajveri Hostel', 'HAJ', Gender.MALE);

    const devPasswordHash = await bcrypt.hash('Password123!', 12);

    // 2. Seed Users (idempotent)
    const ensureUser = async (payload: {
        identifier: string;
        fullName: string;
        role: UserRole;
        staffTitle: StaffTitle | null;
        assignedHostelId: string | null;
    }) => {
        let user = await userRepo.findOne({ where: { identifier: payload.identifier } });
        if (!user) {
            user = userRepo.create({
                ...payload,
                passwordHash: devPasswordHash,
                status: AccountStatus.ACTIVE,
            });
            user = await userRepo.save(user);
        }
        return user;
    };

    await ensureUser({
        identifier: 'admin.hms',
        fullName: 'System Administrator',
        role: UserRole.SYSTEM_ADMIN,
        staffTitle: StaffTitle.ADMIN,
        assignedHostelId: null,
    });

    await ensureUser({
        identifier: 'mgr.zakariya',
        fullName: 'Zakariya Hostel Manager',
        role: UserRole.HOSTEL_MANAGER,
        staffTitle: StaffTitle.MANAGER,
        assignedHostelId: zakariya.id,
    });

    await ensureUser({
        identifier: 'mgr.hajveri',
        fullName: 'Hajveri Hostel Manager',
        role: UserRole.HOSTEL_MANAGER,
        staffTitle: StaffTitle.MANAGER,
        assignedHostelId: hajveri.id,
    });

    const studentAUser = await ensureUser({
        identifier: '401001',
        fullName: 'Ahmed Raza',
        role: UserRole.STUDENT,
        staffTitle: null,
        assignedHostelId: zakariya.id,
    });

    const studentBUser = await ensureUser({
        identifier: '401002',
        fullName: 'Bilal Khan',
        role: UserRole.STUDENT,
        staffTitle: null,
        assignedHostelId: hajveri.id,
    });

    // 3. Seed Student Profiles (idempotent)
    const ensureStudent = async (payload: Partial<Student> & { cmsId: string }) => {
        let student = await studentRepo.findOne({ where: { cmsId: payload.cmsId } });
        if (!student) {
            student = studentRepo.create(payload);
            student = await studentRepo.save(student);
        }
        return student;
    };

    const studentA = await ensureStudent({
        userId: studentAUser.id,
        hostelId: zakariya.id,
        cmsId: '401001',
        dateOfBirth: '2004-05-14',
        gender: Gender.MALE,
        school: 'SEECS',
        department: 'Computer Science',
        degree: 'BS Computer Science',
        semester: 6,
        phone: '+92-300-0000001',
        email: 'ahmed.raza.synthetic@example.edu.pk',
        permanentAddress: 'House 12, Synthetic Street 4, Lahore',
        presentAddress: 'Zakariya Hostel, NUST H-12, Islamabad',
        guardianName: 'Tariq Raza',
        guardianContact: '+92-300-0000002',
        guardianRelationship: 'Father',
        residencyStatus: ResidencyStatus.ACTIVE,
        joiningDate: '2024-09-01',
    });

    const studentB = await ensureStudent({
        userId: studentBUser.id,
        hostelId: hajveri.id,
        cmsId: '401002',
        dateOfBirth: '2004-08-22',
        gender: Gender.MALE,
        school: 'SMME',
        department: 'Mechanical Engineering',
        degree: 'BE Mechanical Engineering',
        semester: 5,
        phone: '+92-300-0000003',
        email: 'bilal.khan.synthetic@example.edu.pk',
        permanentAddress: 'House 25, Synthetic Avenue, Rawalpindi',
        presentAddress: 'Hajveri Hostel, NUST H-12, Islamabad',
        guardianName: 'Imran Khan',
        guardianContact: '+92-300-0000004',
        guardianRelationship: 'Father',
        residencyStatus: ResidencyStatus.PENDING_ALLOCATION,
        joiningDate: '2025-09-01',
    });

    console.log('\nSynthetic seed complete! Dev password for all accounts: Password123!');
    console.table([
        { role: 'SYSTEM_ADMIN', identifier: 'admin.hms', hostel: 'ALL', studentId: '-' },
        { role: 'HOSTEL_MANAGER', identifier: 'mgr.zakariya', hostel: 'Zakariya', studentId: '-' },
        { role: 'HOSTEL_MANAGER', identifier: 'mgr.hajveri', hostel: 'Hajveri', studentId: '-' },
        { role: 'STUDENT', identifier: '401001', hostel: 'Zakariya', studentId: studentA.id },
        { role: 'STUDENT', identifier: '401002', hostel: 'Hajveri', studentId: studentB.id },
    ]);

    await AppDataSource.destroy();
}

seed().catch(async (err) => {
    console.error('Seed failed:', err);
    if (AppDataSource.isInitialized) {
        await AppDataSource.destroy();
    }
    process.exit(1);
});