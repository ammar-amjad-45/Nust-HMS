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
  ClearanceStageStatus,
  ClearanceStatus,
} from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { Student } from '../../students/entities/student.entity';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'clearance_requests' })
@Index('idx_clearance_hostel_status', ['hostelId', 'status'])
@Index('idx_clearance_student_created', ['studentId', 'createdAt'])
export class ClearanceRequest {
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

  @Column({ name: 'planned_checkout_date', type: 'date' })
  plannedCheckoutDate: string;

  @Column({ name: 'reason', type: 'text' })
  reason: string;

  @Column({
    name: 'status',
    type: 'varchar',
    length: 30,
    default: ClearanceStatus.HOSTEL_CLEARANCE_PENDING,
  })
  status: ClearanceStatus;

  // Stage 1 — Hostel Verification
  @Column({
    name: 'hostel_stage_status',
    type: 'varchar',
    length: 20,
    default: ClearanceStageStatus.PENDING,
  })
  hostelStageStatus: ClearanceStageStatus;

  @Column({ name: 'room_condition_ok', type: 'boolean', nullable: true })
  roomConditionOk: boolean | null;

  @Column({ name: 'inventory_checked_ok', type: 'boolean', nullable: true })
  inventoryCheckedOk: boolean | null;

  @Column({ name: 'keys_and_card_returned', type: 'boolean', nullable: true })
  keysAndCardReturned: boolean | null;

  @Column({
    name: 'damage_charges_pkr',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: '0.00',
  })
  damageChargesPkr: string;

  @Column({
    name: 'hostel_verified_by_user_id',
    type: 'uuid',
    nullable: true,
  })
  hostelVerifiedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'hostel_verified_by_user_id' })
  hostelVerifiedByUser: User | null;

  @Column({ name: 'hostel_verified_at', type: 'timestamptz', nullable: true })
  hostelVerifiedAt: Date | null;

  @Column({ name: 'hostel_remarks', type: 'text', nullable: true })
  hostelRemarks: string | null;

  // Stage 2 — Mess Verification
  @Column({
    name: 'mess_stage_status',
    type: 'varchar',
    length: 20,
    default: ClearanceStageStatus.PENDING,
  })
  messStageStatus: ClearanceStageStatus;

  @Column({
    name: 'unpaid_mess_dues_snapshot',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: '0.00',
  })
  unpaidMessDuesSnapshot: string;

  @Column({
    name: 'mess_authorized_by_name',
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  messAuthorizedByName: string | null;

  @Column({
    name: 'mess_verified_by_user_id',
    type: 'uuid',
    nullable: true,
  })
  messVerifiedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'mess_verified_by_user_id' })
  messVerifiedByUser: User | null;

  @Column({ name: 'mess_verified_at', type: 'timestamptz', nullable: true })
  messVerifiedAt: Date | null;

  @Column({ name: 'mess_remarks', type: 'text', nullable: true })
  messRemarks: string | null;

  // Stage 3 — Fee / Accounts Verification
  @Column({
    name: 'fee_stage_status',
    type: 'varchar',
    length: 20,
    default: ClearanceStageStatus.PENDING,
  })
  feeStageStatus: ClearanceStageStatus;

  @Column({
    name: 'security_refund_amount_pkr',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: '0.00',
  })
  securityRefundAmountPkr: string;

  @Column({
    name: 'fee_authorized_by_name',
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  feeAuthorizedByName: string | null;

  @Column({
    name: 'fee_verified_by_user_id',
    type: 'uuid',
    nullable: true,
  })
  feeVerifiedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'fee_verified_by_user_id' })
  feeVerifiedByUser: User | null;

  @Column({ name: 'fee_verified_at', type: 'timestamptz', nullable: true })
  feeVerifiedAt: Date | null;

  @Column({ name: 'fee_remarks', type: 'text', nullable: true })
  feeRemarks: string | null;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
