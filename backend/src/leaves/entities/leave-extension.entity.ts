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
import { LeaveExtensionStatus } from '../../common/constants/enums';
import { User } from '../../users/entities/user.entity';
import { LeaveRequest } from './leave-request.entity';

@Entity({ name: 'leave_extensions' })
@Index('idx_leave_extensions_leave_status', ['leaveRequestId', 'status'])
export class LeaveExtension {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'leave_request_id', type: 'uuid' })
  leaveRequestId: string;

  @ManyToOne(() => LeaveRequest, (leave) => leave.extensions, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'leave_request_id' })
  leaveRequest: LeaveRequest;

  @Column({ name: 'previous_expected_return_at', type: 'timestamptz' })
  previousExpectedReturnAt: Date;

  @Column({ name: 'requested_return_at', type: 'timestamptz' })
  requestedReturnAt: Date;

  @Column({ name: 'reason', type: 'text' })
  reason: string;

  @Column({
    name: 'status',
    type: 'varchar',
    length: 20,
    default: LeaveExtensionStatus.PENDING,
  })
  status: LeaveExtensionStatus;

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
}
