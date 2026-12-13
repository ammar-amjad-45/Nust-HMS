import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { MaintenanceStatus } from '../../common/constants/enums';
import { User } from '../../users/entities/user.entity';
import { MaintenanceRequest } from './maintenance-request.entity';

@Entity({ name: 'maintenance_status_history' })
@Index('idx_maintenance_status_history_request_id', ['maintenanceRequestId'])
export class MaintenanceStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'maintenance_request_id', type: 'uuid' })
  maintenanceRequestId: string;

  @ManyToOne(() => MaintenanceRequest, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'maintenance_request_id' })
  maintenanceRequest: MaintenanceRequest;

  @Column({ name: 'changed_by_user_id', type: 'uuid', nullable: true })
  changedByUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'changed_by_user_id' })
  changedByUser: User | null;

  @Column({
    name: 'previous_status',
    type: 'varchar',
    length: 20,
    nullable: true,
  })
  previousStatus: MaintenanceStatus | null;

  @Column({ name: 'new_status', type: 'varchar', length: 20 })
  newStatus: MaintenanceStatus;

  @Column({ name: 'remarks', type: 'text', nullable: true })
  remarks: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
