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
import { VisitorRequestStatus } from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { Student } from '../../students/entities/student.entity';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'visitor_requests' })
@Index('idx_visitor_requests_hostel_visit_date', ['hostelId', 'visitDate'])
@Index('idx_visitor_requests_hostel_status', ['hostelId', 'status'])
@Index('idx_visitor_requests_student_created', ['studentId', 'createdAt'])
export class VisitorRequest {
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

  @Column({ name: 'visitor_name', type: 'varchar', length: 150 })
  visitorName: string;

  @Column({ name: 'visitor_cnic', type: 'varchar', length: 30 })
  visitorCnic: string;

  @Column({ name: 'visitor_phone', type: 'varchar', length: 30 })
  visitorPhone: string;

  @Column({ name: 'relationship', type: 'varchar', length: 60 })
  relationship: string;

  @Column({ name: 'visit_date', type: 'date' })
  visitDate: string;

  @Column({ name: 'expected_arrival_time', type: 'varchar', length: 5 })
  expectedArrivalTime: string;

  @Column({ name: 'purpose', type: 'text' })
  purpose: string;

  @Column({
    name: 'status',
    type: 'varchar',
    length: 20,
    default: VisitorRequestStatus.PENDING,
  })
  status: VisitorRequestStatus;

  @Column({ name: 'decided_by_user_id', type: 'uuid', nullable: true })
  decidedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'decided_by_user_id' })
  decidedByUser: User | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt: Date | null;

  @Column({ name: 'manager_remarks', type: 'text', nullable: true })
  managerRemarks: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
