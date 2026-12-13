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
import {
  AttendanceStatus,
  AttendanceVerificationMethod,
} from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { Student } from '../../students/entities/student.entity';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'attendance_records' })
@Unique('uq_attendance_records_student_date', ['studentId', 'attendanceDate'])
@Index('idx_attendance_records_hostel_date', ['hostelId', 'attendanceDate'])
@Index('idx_attendance_records_student_date', ['studentId', 'attendanceDate'])
export class AttendanceRecord {
  @PrimaryGeneratedColumn('uuid')
  id: string;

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

  @Column({ name: 'attendance_date', type: 'date' })
  attendanceDate: string;

  @Column({ name: 'status', type: 'varchar', length: 30 })
  status: AttendanceStatus;

  @Column({ name: 'verification_method', type: 'varchar', length: 20 })
  verificationMethod: AttendanceVerificationMethod;

  @Column({ name: 'submitted_at', type: 'timestamptz' })
  submittedAt: Date;

  @Column({ name: 'latitude', type: 'double precision', nullable: true })
  latitude: number | null;

  @Column({ name: 'longitude', type: 'double precision', nullable: true })
  longitude: number | null;

  @Column({ name: 'accuracy_meters', type: 'double precision', nullable: true })
  accuracyMeters: number | null;

  @Column({ name: 'verified_by_user_id', type: 'uuid', nullable: true })
  verifiedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'verified_by_user_id' })
  verifiedByUser: User | null;

  @Column({ name: 'manual_reason', type: 'text', nullable: true })
  manualReason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
