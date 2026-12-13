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
import { SemesterFreezeStatus } from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { Student } from '../../students/entities/student.entity';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'semester_freeze_requests' })
@Index('idx_semester_freeze_hostel_status', ['hostelId', 'status'])
@Index('idx_semester_freeze_student_created', ['studentId', 'createdAt'])
export class SemesterFreezeRequest {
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

  @Column({ name: 'leaving_date', type: 'date' })
  leavingDate: string;

  @Column({ name: 'expected_rejoin_date', type: 'date' })
  expectedRejoinDate: string;

  @Column({ name: 'reason', type: 'text' })
  reason: string;

  @Column({ name: 'supporting_document_url', type: 'text', nullable: true })
  supportingDocumentUrl: string | null;

  @Column({
    name: 'status',
    type: 'varchar',
    length: 30,
    default: SemesterFreezeStatus.PENDING_MANAGER_REVIEW,
  })
  status: SemesterFreezeStatus;

  @Column({
    name: 'manager_reviewed_by_user_id',
    type: 'uuid',
    nullable: true,
  })
  managerReviewedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'manager_reviewed_by_user_id' })
  managerReviewedByUser: User | null;

  @Column({ name: 'manager_reviewed_at', type: 'timestamptz', nullable: true })
  managerReviewedAt: Date | null;

  @Column({ name: 'manager_remarks', type: 'text', nullable: true })
  managerRemarks: string | null;

  @Column({
    name: 'final_decided_by_user_id',
    type: 'uuid',
    nullable: true,
  })
  finalDecidedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'final_decided_by_user_id' })
  finalDecidedByUser: User | null;

  @Column({ name: 'final_decided_at', type: 'timestamptz', nullable: true })
  finalDecidedAt: Date | null;

  @Column({
    name: 'final_authorized_by_name',
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  finalAuthorizedByName: string | null;

  @Column({ name: 'final_remarks', type: 'text', nullable: true })
  finalRemarks: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
