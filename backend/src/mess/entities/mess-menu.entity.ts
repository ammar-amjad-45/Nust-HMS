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
import { DayOfWeek, MealType } from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'mess_menus' })
@Unique('uq_mess_menus_hostel_day_meal', ['hostelId', 'dayOfWeek', 'mealType'])
@Index('idx_mess_menus_hostel_id', ['hostelId'])
export class MessMenu {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'hostel_id', type: 'uuid' })
  hostelId: string;

  @ManyToOne(() => Hostel, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'hostel_id' })
  hostel: Hostel;

  @Column({ name: 'day_of_week', type: 'varchar', length: 15 })
  dayOfWeek: DayOfWeek;

  @Column({ name: 'meal_type', type: 'varchar', length: 15 })
  mealType: MealType;

  @Column({ name: 'start_time', type: 'varchar', length: 5 })
  startTime: string;

  @Column({ name: 'end_time', type: 'varchar', length: 5 })
  endTime: string;

  @Column({ name: 'items', type: 'jsonb' })
  items: string[];

  @Column({ name: 'notes', type: 'text', nullable: true })
  notes: string | null;

  @Column({ name: 'updated_by_user_id', type: 'uuid', nullable: true })
  updatedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'updated_by_user_id' })
  updatedByUser: User | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
