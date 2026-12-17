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
  ProfileCorrectionCategory,
  ProfileCorrectionStatus,
} from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { User } from '../../users/entities/user.entity';
import { Student } from './student.entity';

@Entity('profile_correction_requests')
@Index('idx_profile_corrections_student_created', ['studentId', 'createdAt'])
@Index('idx_profile_corrections_hostel_category_status', [
  'hostelId',
  'fieldCategory',
  'status',
])
export class ProfileCorrectionRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    name: 'reference_code',
    type: 'varchar',
    length: 30,
    unique: true,
  })
  referenceCode: string;

  @Column({ name: 'student_id', type: 'uuid' })
  studentId: string;

  @ManyToOne(() => Student, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'student_id' })
  student: Student;

  @Column({ name: 'hostel_id', type: 'uuid', nullable: true })
  hostelId: string | null;

  @ManyToOne(() => Hostel, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'hostel_id' })
  hostel: Hostel | null;

  @Column({ name: 'field_key', type: 'varchar', length: 60 })
  fieldKey: string;

  @Column({ name: 'field_label', type: 'varchar', length: 120 })
  fieldLabel: string;

  @Column({ name: 'field_category', type: 'varchar', length: 20 })
  fieldCategory: ProfileCorrectionCategory;

  @Column({ name: 'current_value', type: 'text', nullable: true })
  currentValue: string | null;

  @Column({ name: 'requested_value', type: 'text' })
  requestedValue: string;

  @Column({
    name: 'requested_changes',
    type: 'jsonb',
    default: () => "'{}'::jsonb",
  })
  requestedChanges: Record<string, unknown>;

  @Column({ name: 'reason', type: 'text' })
  reason: string;

  @Column({
    name: 'attachment_urls',
    type: 'jsonb',
    default: () => "'[]'::jsonb",
  })
  attachmentUrls: string[];

  @Column({
    name: 'status',
    type: 'varchar',
    length: 20,
    default: ProfileCorrectionStatus.PENDING,
  })
  status: ProfileCorrectionStatus;

  @Column({ name: 'reviewed_by_user_id', type: 'uuid', nullable: true })
  reviewedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reviewed_by_user_id' })
  reviewedByUser: User | null;

  @Column({ name: 'review_remarks', type: 'text', nullable: true })
  reviewRemarks: string | null;

  @Column({ name: 'reviewed_at', type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
