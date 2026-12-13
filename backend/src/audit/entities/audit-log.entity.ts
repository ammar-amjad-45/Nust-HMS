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
  AuditAction,
  AuditResult,
  UserRole,
} from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'audit_logs' })
@Index('idx_audit_logs_entity_type_id', ['entityType', 'entityId'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('idx_audit_logs_actor_user_id')
  @Column({ name: 'actor_user_id', type: 'uuid', nullable: true })
  actorUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'actor_user_id' })
  actorUser: User | null;

  @Column({ name: 'actor_role', type: 'varchar', length: 30, nullable: true })
  actorRole: UserRole | string | null;

  @Index('idx_audit_logs_action')
  @Column({ name: 'action', type: 'varchar', length: 100 })
  action: AuditAction | string;

  @Column({ name: 'entity_type', type: 'varchar', length: 60 })
  entityType: string;

  @Column({ name: 'entity_id', type: 'uuid', nullable: true })
  entityId: string | null;

  @Index('idx_audit_logs_hostel_id')
  @Column({ name: 'hostel_id', type: 'uuid', nullable: true })
  hostelId: string | null;

  @ManyToOne(() => Hostel, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'hostel_id' })
  hostel: Hostel | null;

  @Column({ name: 'previous_values', type: 'jsonb', nullable: true })
  previousValues: Record<string, unknown> | null;

  @Column({ name: 'new_values', type: 'jsonb', nullable: true })
  newValues: Record<string, unknown> | null;

  @Column({ name: 'reason', type: 'text', nullable: true })
  reason: string | null;

  @Column({
    name: 'result',
    type: 'varchar',
    length: 20,
    default: AuditResult.SUCCESS,
  })
  result: AuditResult;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
