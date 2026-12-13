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
import { RoomStatus, RoomType } from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { Floor } from './floor.entity';

@Entity({ name: 'rooms' })
@Unique('uq_rooms_hostel_number', ['hostelId', 'roomNumber'])
export class Room {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('idx_rooms_hostel_id')
  @Column({ name: 'hostel_id', type: 'uuid' })
  hostelId: string;

  @ManyToOne(() => Hostel, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'hostel_id' })
  hostel: Hostel;

  @Index('idx_rooms_floor_id')
  @Column({ name: 'floor_id', type: 'uuid' })
  floorId: string;

  @ManyToOne(() => Floor, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'floor_id' })
  floor: Floor;

  @Column({ name: 'room_number', type: 'varchar', length: 30 })
  roomNumber: string;

  @Column({ name: 'room_type', type: 'varchar', length: 30 })
  roomType: RoomType;

  @Column({ name: 'capacity', type: 'smallint' })
  capacity: number;

  @Column({
    name: 'status',
    type: 'varchar',
    length: 20,
    default: RoomStatus.AVAILABLE,
  })
  status: RoomStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
