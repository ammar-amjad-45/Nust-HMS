import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { BedStatus } from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { Room } from './room.entity';

@Entity({ name: 'beds' })
@Unique('uq_beds_room_label', ['roomId', 'bedLabel'])
export class Bed {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('idx_beds_room_id')
  @Column({ name: 'room_id', type: 'uuid' })
  roomId: string;

  @ManyToOne(() => Room, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'room_id' })
  room: Room;

  @Index('idx_beds_hostel_id')
  @Column({ name: 'hostel_id', type: 'uuid' })
  hostelId: string;

  @ManyToOne(() => Hostel, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'hostel_id' })
  hostel: Hostel;

  @Column({ name: 'bed_label', type: 'varchar', length: 20 })
  bedLabel: string;

  @Column({
    name: 'status',
    type: 'varchar',
    length: 20,
    default: BedStatus.AVAILABLE,
  })
  status: BedStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
