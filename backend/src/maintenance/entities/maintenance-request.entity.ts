import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import {
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceStatus,
} from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { Room } from '../../rooms/entities/room.entity';
import { Student } from '../../students/entities/student.entity';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'maintenance_requests' })
@Index('idx_maintenance_requests_hostel_status', ['hostelId', 'status'])
@Index('idx_maintenance_requests_student_created', ['studentId', 'createdAt'])
export class MaintenanceRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'reference_code', type: 'varchar', length: 30, unique: true })
  referenceCode: string;

  @Column({ name: 'student_id', type: 'uuid' })
  studentId: string;

  @ManyToOne(() => Student, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'student_id' })
  student: Student;

  @Column({ name: 'hostel_id', type: 'uuid' })
  hostelId: string;

  @ManyToOne(() => Hostel, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'hostel_id' })
  hostel: Hostel;

  @Column({ name: 'room_id', type: 'uuid', nullable: true })
  roomId: string | null;

  @ManyToOne(() => Room, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'room_id' })
  room: Room | null;

  @Column({ name: 'category', type: 'varchar', length: 30 })
  category: MaintenanceCategory;

  @Column({
    name: 'priority',
    type: 'varchar',
    length: 20,
    default: MaintenancePriority.MEDIUM,
  })
  priority: MaintenancePriority;

  @Column({ name: 'location_description', type: 'varchar', length: 200 })
  locationDescription: string;

  @Column({ name: 'description', type: 'text' })
  description: string;

  @Column({ name: 'photo_urls', type: 'jsonb', default: () => "'[]'::jsonb" })
  photoUrls: string[];

  @Column({
    name: 'status',
    type: 'varchar',
    length: 20,
    default: MaintenanceStatus.PENDING,
  })
  status: MaintenanceStatus;

  @Column({
    name: 'assigned_to_name',
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  assignedToName: string | null;

  @Column({
    name: 'assigned_to_contact',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  assignedToContact: string | null;

  @Column({ name: 'assigned_by_user_id', type: 'uuid', nullable: true })
  assignedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'assigned_by_user_id' })
  assignedByUser: User | null;

  @Column({ name: 'assigned_at', type: 'timestamptz', nullable: true })
  assignedAt: Date | null;

  @Column({ name: 'completed_by_user_id', type: 'uuid', nullable: true })
  completedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'completed_by_user_id' })
  completedByUser: User | null;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  @Column({ name: 'completion_remarks', type: 'text', nullable: true })
  completionRemarks: string | null;

  @Column({ name: 'completion_evidence_url', type: 'text', nullable: true })
  completionEvidenceUrl: string | null;

  @Column({
    name: 'student_resolution_confirmed',
    type: 'boolean',
    default: false,
  })
  studentResolutionConfirmed: boolean;

  @Column({
    name: 'student_confirmed_at',
    type: 'timestamptz',
    nullable: true,
  })
  studentConfirmedAt: Date | null;

  @Column({
    name: 'student_confirmation_remarks',
    type: 'text',
    nullable: true,
  })
  studentConfirmationRemarks: string | null;

  @Column({ name: 'reopen_count', type: 'smallint', default: 0 })
  reopenCount: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
