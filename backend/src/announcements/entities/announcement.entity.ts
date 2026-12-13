import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import {
  AnnouncementPriority,
  AnnouncementScope,
} from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'announcements' })
export class Announcement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'title', type: 'varchar', length: 200 })
  title: string;

  @Column({ name: 'body', type: 'text' })
  body: string;

  @Column({ name: 'scope', type: 'varchar', length: 25 })
  scope: AnnouncementScope;

  @Column({ name: 'hostel_id', type: 'uuid', nullable: true })
  hostelId: string | null;

  @ManyToOne(() => Hostel, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'hostel_id' })
  hostel: Hostel | null;

  @Column({
    name: 'priority',
    type: 'varchar',
    length: 20,
    default: AnnouncementPriority.NORMAL,
  })
  priority: AnnouncementPriority;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({
    name: 'published_at',
    type: 'timestamptz',
    default: () => 'now()',
  })
  publishedAt: Date;

  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt: Date | null;

  @Column({ name: 'published_by_user_id', type: 'uuid' })
  publishedByUserId: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'published_by_user_id' })
  publishedByUser: User;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
