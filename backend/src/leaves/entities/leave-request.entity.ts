import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import {
  LeaveCancellationStatus,
  LeaveReturnStatus,
  LeaveStatus,
} from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { Student } from '../../students/entities/student.entity';
import { User } from '../../users/entities/user.entity';
import { LeaveExtension } from './leave-extension.entity';

@Entity({ name: 'leave_requests' })
@Index('idx_leave_requests_student_status', ['studentId', 'status'])
@Index('idx_leave_requests_hostel_status_return', [
  'hostelId',
  'status',
  'returnStatus',
])
@Index('idx_leave_requests_hostel_expected_return', [
  'hostelId',
  'expectedReturnAt',
])
export class LeaveRequest {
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

  @Column({ name: 'departure_at', type: 'timestamptz' })
  departureAt: Date;

  @Column({ name: 'expected_return_at', type: 'timestamptz' })
  expectedReturnAt: Date;

  @Column({ name: 'actual_return_at', type: 'timestamptz', nullable: true })
  actualReturnAt: Date | null;

  @Column({ name: 'destination', type: 'varchar', length: 200 })
  destination: string;

  @Column({ name: 'reason', type: 'text' })
  reason: string;

  @Column({ name: 'supporting_document_url', type: 'text', nullable: true })
  supportingDocumentUrl: string | null;

  @Column({
    name: 'status',
    type: 'varchar',
    length: 20,
    default: LeaveStatus.PENDING,
  })
  status: LeaveStatus;

  @Column({
    name: 'return_status',
    type: 'varchar',
    length: 20,
    default: LeaveReturnStatus.NOT_APPLICABLE,
  })
  returnStatus: LeaveReturnStatus;

  @Column({ name: 'decided_by_user_id', type: 'uuid', nullable: true })
  decidedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'decided_by_user_id' })
  decidedByUser: User | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt: Date | null;

  @Column({ name: 'manager_remarks', type: 'text', nullable: true })
  managerRemarks: string | null;

  @Column({
    name: 'cancellation_status',
    type: 'varchar',
    length: 20,
    default: LeaveCancellationStatus.NONE,
  })
  cancellationStatus: LeaveCancellationStatus;

  @Column({ name: 'cancellation_reason', type: 'text', nullable: true })
  cancellationReason: string | null;

  @Column({
    name: 'cancellation_requested_at',
    type: 'timestamptz',
    nullable: true,
  })
  cancellationRequestedAt: Date | null;

  @Column({
    name: 'cancellation_decided_by_user_id',
    type: 'uuid',
    nullable: true,
  })
  cancellationDecidedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'cancellation_decided_by_user_id' })
  cancellationDecidedByUser: User | null;

  @Column({
    name: 'cancellation_decided_at',
    type: 'timestamptz',
    nullable: true,
  })
  cancellationDecidedAt: Date | null;

  @Column({
    name: 'cancellation_decision_remarks',
    type: 'text',
    nullable: true,
  })
  cancellationDecisionRemarks: string | null;

  @Column({ name: 'return_recorded_by_user_id', type: 'uuid', nullable: true })
  returnRecordedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'return_recorded_by_user_id' })
  returnRecordedByUser: User | null;

  @Column({ name: 'return_recorded_at', type: 'timestamptz', nullable: true })
  returnRecordedAt: Date | null;

  @Column({ name: 'return_remarks', type: 'text', nullable: true })
  returnRemarks: string | null;

  @OneToMany(() => LeaveExtension, (ext) => ext.leaveRequest)
  extensions: LeaveExtension[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
