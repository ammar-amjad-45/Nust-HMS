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
  ComplaintCategory,
  ComplaintStatus,
} from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { Student } from '../../students/entities/student.entity';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'complaints' })
@Index('idx_complaints_hostel_conf_status', [
  'hostelId',
  'isConfidentialAgainstManager',
  'status',
])
@Index('idx_complaints_student_created', ['studentId', 'createdAt'])
export class Complaint {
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

  @Column({ name: 'category', type: 'varchar', length: 30 })
  category: ComplaintCategory;

  @Column({
    name: 'is_confidential_against_manager',
    type: 'boolean',
    default: false,
  })
  isConfidentialAgainstManager: boolean;

  @Column({ name: 'subject', type: 'varchar', length: 200 })
  subject: string;

  @Column({ name: 'description', type: 'text' })
  description: string;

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
    default: ComplaintStatus.SUBMITTED,
  })
  status: ComplaintStatus;

  @Column({ name: 'handled_by_user_id', type: 'uuid', nullable: true })
  handledByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'handled_by_user_id' })
  handledByUser: User | null;

  @Column({ name: 'handled_at', type: 'timestamptz', nullable: true })
  handledAt: Date | null;

  @Column({ name: 'resolution_remarks', type: 'text', nullable: true })
  resolutionRemarks: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
