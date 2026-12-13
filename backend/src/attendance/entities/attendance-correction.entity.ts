import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import {
  AttendanceStatus,
  AttendanceVerificationMethod,
} from '../../common/constants/enums';
import { User } from '../../users/entities/user.entity';
import { AttendanceRecord } from './attendance-record.entity';

@Entity({ name: 'attendance_corrections' })
@Index('idx_attendance_corrections_record_id', ['attendanceRecordId'])
export class AttendanceCorrection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'attendance_record_id', type: 'uuid' })
  attendanceRecordId: string;

  @ManyToOne(() => AttendanceRecord, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'attendance_record_id' })
  attendanceRecord: AttendanceRecord;

  @Column({ name: 'corrected_by_user_id', type: 'uuid' })
  correctedByUserId: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'corrected_by_user_id' })
  correctedByUser: User;

  @Column({ name: 'previous_status', type: 'varchar', length: 30 })
  previousStatus: AttendanceStatus;

  @Column({ name: 'new_status', type: 'varchar', length: 30 })
  newStatus: AttendanceStatus;

  @Column({ name: 'previous_verification_method', type: 'varchar', length: 20 })
  previousVerificationMethod: AttendanceVerificationMethod;

  @Column({ name: 'new_verification_method', type: 'varchar', length: 20 })
  newVerificationMethod: AttendanceVerificationMethod;

  @Column({ name: 'reason', type: 'text' })
  reason: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
