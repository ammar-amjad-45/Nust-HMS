import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { InvoiceStatus } from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { Student } from '../../students/entities/student.entity';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'mess_invoices' })
@Unique('uq_mess_invoices_student_month', ['studentId', 'billingMonth'])
@Index('idx_mess_invoices_hostel_month_status', [
  'hostelId',
  'billingMonth',
  'status',
])
@Index('idx_mess_invoices_student_month', ['studentId', 'billingMonth'])
export class MessInvoice {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'challan_number', type: 'varchar', length: 40, unique: true })
  challanNumber: string;

  @Column({
    name: 'one_bill_reference',
    type: 'varchar',
    length: 40,
    unique: true,
  })
  oneBillReference: string;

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

  @Column({ name: 'billing_month', type: 'varchar', length: 7 })
  billingMonth: string;

  @Column({ name: 'issue_date', type: 'date' })
  issueDate: string;

  @Column({ name: 'due_date', type: 'date' })
  dueDate: string;

  @Column({ name: 'days_in_month', type: 'smallint' })
  daysInMonth: number;

  @Column({
    name: 'monthly_rate_snapshot',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  monthlyRateSnapshot: string;

  @Column({
    name: 'daily_rate_snapshot',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  dailyRateSnapshot: string;

  @Column({ name: 'eligible_mess_off_days', type: 'smallint', default: 0 })
  eligibleMessOffDays: number;

  @Column({
    name: 'mess_off_deduction',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: '0.00',
  })
  messOffDeduction: string;

  @Column({
    name: 'refundable_security',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: '0.00',
  })
  refundableSecurity: string;

  @Column({
    name: 'base_mess_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  baseMessAmount: string;

  @Column({
    name: 'adjustments_total',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: '0.00',
  })
  adjustmentsTotal: string;

  @Column({ name: 'late_fine_schedule_snapshot', type: 'jsonb' })
  lateFineScheduleSnapshot: Record<string, unknown>;

  @Column({
    name: 'late_fine_applied',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: '0.00',
  })
  lateFineApplied: string;

  @Column({ name: 'total_payable', type: 'numeric', precision: 12, scale: 2 })
  totalPayable: string;

  @Column({
    name: 'status',
    type: 'varchar',
    length: 30,
    default: InvoiceStatus.UNPAID,
  })
  status: InvoiceStatus;

  @Column({
    name: 'room_number_snapshot',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  roomNumberSnapshot: string | null;

  @Column({
    name: 'has_attendance_discrepancy',
    type: 'boolean',
    default: false,
  })
  hasAttendanceDiscrepancy: boolean;

  @Column({ name: 'discrepancy_count', type: 'smallint', default: 0 })
  discrepancyCount: number;

  @Column({ name: 'generated_by_user_id', type: 'uuid', nullable: true })
  generatedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'generated_by_user_id' })
  generatedByUser: User | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
