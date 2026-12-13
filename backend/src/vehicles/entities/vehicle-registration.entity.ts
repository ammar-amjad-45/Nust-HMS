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
import { VehicleStatus, VehicleType } from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { Student } from '../../students/entities/student.entity';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'vehicle_registrations' })
@Index('idx_vehicle_registrations_hostel_status', ['hostelId', 'status'])
@Index('idx_vehicle_registrations_student_created', ['studentId', 'createdAt'])
export class VehicleRegistration {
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

  @Column({ name: 'registration_number', type: 'varchar', length: 40 })
  registrationNumber: string;

  @Column({ name: 'vehicle_type', type: 'varchar', length: 20 })
  vehicleType: VehicleType;

  @Column({ name: 'make_model', type: 'varchar', length: 120 })
  makeModel: string;

  @Column({ name: 'colour', type: 'varchar', length: 40 })
  colour: string;

  @Column({ name: 'ownership_info', type: 'varchar', length: 200 })
  ownershipInfo: string;

  @Column({
    name: 'engine_number',
    type: 'varchar',
    length: 80,
    nullable: true,
  })
  engineNumber: string | null;

  @Column({
    name: 'chassis_number',
    type: 'varchar',
    length: 80,
    nullable: true,
  })
  chassisNumber: string | null;

  @Column({
    name: 'driving_licence_number',
    type: 'varchar',
    length: 80,
    nullable: true,
  })
  drivingLicenceNumber: string | null;

  @Column({ name: 'parking_reason', type: 'text', nullable: true })
  parkingReason: string | null;

  @Column({ name: 'document_urls', type: 'jsonb', default: () => "'[]'::jsonb" })
  documentUrls: string[];

  @Column({
    name: 'status',
    type: 'varchar',
    length: 20,
    default: VehicleStatus.PENDING,
  })
  status: VehicleStatus;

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

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
