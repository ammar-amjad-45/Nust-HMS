import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import {
  MealType,
  MessFeedbackCategory,
  MessFeedbackStatus,
} from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { Student } from '../../students/entities/student.entity';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'mess_feedback' })
@Index('idx_mess_feedback_hostel_meal_date', ['hostelId', 'mealDate'])
@Index('idx_mess_feedback_student_created', ['studentId', 'createdAt'])
export class MessFeedback {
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

  @Column({ name: 'meal_date', type: 'date' })
  mealDate: string;

  @Column({ name: 'meal_type', type: 'varchar', length: 15 })
  mealType: MealType;

  @Column({ name: 'category', type: 'varchar', length: 30 })
  category: MessFeedbackCategory;

  @Column({ name: 'rating', type: 'smallint' })
  rating: number;

  @Column({ name: 'comment', type: 'text', nullable: true })
  comment: string | null;

  @Column({
    name: 'status',
    type: 'varchar',
    length: 20,
    default: MessFeedbackStatus.SUBMITTED,
  })
  status: MessFeedbackStatus;

  @Column({ name: 'reviewed_by_user_id', type: 'uuid', nullable: true })
  reviewedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reviewed_by_user_id' })
  reviewedByUser: User | null;

  @Column({ name: 'reviewed_at', type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @Column({ name: 'staff_remarks', type: 'text', nullable: true })
  staffRemarks: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
