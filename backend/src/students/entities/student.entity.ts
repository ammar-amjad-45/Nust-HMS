import {
    Column,
    CreateDateColumn,
    DeleteDateColumn,
    Entity,
    Index,
    JoinColumn,
    ManyToOne,
    OneToOne,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from 'typeorm';
import { Gender, ResidencyStatus } from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'students' })
export class Student {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'user_id', type: 'uuid', unique: true })
    userId: string;

    @OneToOne(() => User, { onDelete: 'RESTRICT' })
    @JoinColumn({ name: 'user_id' })
    user: User;

    @Index('idx_students_hostel_id')
    @Column({ name: 'hostel_id', type: 'uuid', nullable: true })
    hostelId: string | null;

    @ManyToOne(() => Hostel, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'hostel_id' })
    hostel: Hostel | null;

    @Column({ name: 'cms_id', type: 'varchar', length: 50, unique: true })
    cmsId: string;

    @Column({ name: 'photo_url', type: 'text', nullable: true })
    photoUrl: string | null;

    @Column({ name: 'date_of_birth', type: 'date', nullable: true })
    dateOfBirth: string | null;

    @Column({ name: 'gender', type: 'varchar', length: 10 })
    gender: Gender;

    @Column({ name: 'school', type: 'varchar', length: 100 })
    school: string;

    @Column({ name: 'department', type: 'varchar', length: 120 })
    department: string;

    @Column({ name: 'degree', type: 'varchar', length: 120 })
    degree: string;

    @Column({ name: 'semester', type: 'smallint' })
    semester: number;

    @Column({ name: 'phone', type: 'varchar', length: 30 })
    phone: string;

    @Column({ name: 'email', type: 'varchar', length: 150 })
    email: string;

    @Column({ name: 'permanent_address', type: 'text' })
    permanentAddress: string;

    @Column({ name: 'present_address', type: 'text' })
    presentAddress: string;

    @Column({ name: 'guardian_name', type: 'varchar', length: 150 })
    guardianName: string;

    @Column({ name: 'guardian_contact', type: 'varchar', length: 30 })
    guardianContact: string;

    @Column({ name: 'guardian_relationship', type: 'varchar', length: 50 })
    guardianRelationship: string;

    @Column({
        name: 'residency_status',
        type: 'varchar',
        length: 30,
        default: ResidencyStatus.PENDING_ALLOCATION,
    })
    residencyStatus: ResidencyStatus;

    @Column({ name: 'joining_date', type: 'date', nullable: true })
    joiningDate: string | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;

    @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
    deletedAt: Date | null;
}