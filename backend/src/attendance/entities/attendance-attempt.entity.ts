import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { AttendanceAttemptOutcome } from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { Student } from '../../students/entities/student.entity';

@Entity({ name: 'attendance_attempts' })
@Unique('uq_attendance_attempts_student_date_num', [
  'studentId',
  'attendanceDate',
  'attemptNumber',
])
@Index('idx_attendance_attempts_hostel_date', ['hostelId', 'attendanceDate'])
export class AttendanceAttempt {
  @PrimaryGeneratedColumn('uuid')
  id: string;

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

  @Column({ name: 'attendance_date', type: 'date' })
  attendanceDate: string;

  @Column({ name: 'attempt_number', type: 'smallint' })
  attemptNumber: number;

  @Column({ name: 'latitude', type: 'double precision' })
  latitude: number;

  @Column({ name: 'longitude', type: 'double precision' })
  longitude: number;

  @Column({ name: 'accuracy_meters', type: 'double precision' })
  accuracyMeters: number;

  @Column({ name: 'outcome', type: 'varchar', length: 40 })
  outcome: AttendanceAttemptOutcome;

  @Column({ name: 'failure_message', type: 'text', nullable: true })
  failureMessage: string | null;

  @Column({ name: 'attempted_at', type: 'timestamptz', default: () => 'now()' })
  attemptedAt: Date;
}
