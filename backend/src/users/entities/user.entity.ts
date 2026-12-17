import {
    Column,
    CreateDateColumn,
    DeleteDateColumn,
    Entity,
    JoinColumn,
    ManyToOne,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from 'typeorm';
import {
    AccountStatus,
    StaffTitle,
    UserRole,
} from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';

@Entity({ name: 'users' })
export class User {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'identifier', type: 'varchar', length: 100, unique: true })
    identifier: string;

    @Column({ name: 'full_name', type: 'varchar', length: 150 })
    fullName: string;

    @Column({ name: 'phone', type: 'varchar', length: 30, nullable: true })
    phone: string | null;

    @Column({ name: 'email', type: 'varchar', length: 150, nullable: true })
    email: string | null;

    @Column({ name: 'password_hash', type: 'text' })
    passwordHash: string;

    @Column({ name: 'role', type: 'varchar', length: 30 })
    role: UserRole;

    @Column({ name: 'staff_title', type: 'varchar', length: 30, nullable: true })
    staffTitle: StaffTitle | null;

    @Column({ name: 'assigned_hostel_id', type: 'uuid', nullable: true })
    assignedHostelId: string | null;

    @ManyToOne(() => Hostel, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'assigned_hostel_id' })
    assignedHostel: Hostel | null;

    @Column({
        name: 'status',
        type: 'varchar',
        length: 20,
        default: AccountStatus.ACTIVE,
    })
    status: AccountStatus;

    @Column({
        name: 'confidential_complaints_authorized',
        type: 'boolean',
        default: false,
    })
    confidentialComplaintsAuthorized: boolean;

    @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true })
    lastLoginAt: Date | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;

    @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
    deletedAt: Date | null;
}