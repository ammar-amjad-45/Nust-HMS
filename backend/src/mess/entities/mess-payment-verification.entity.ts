import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import {
  PaymentChannel,
  ResponsibleDepartment,
} from '../../common/constants/enums';
import { User } from '../../users/entities/user.entity';
import { MessInvoice } from './mess-invoice.entity';

@Entity({ name: 'mess_payment_verifications' })
export class MessPaymentVerification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'invoice_id', type: 'uuid', unique: true })
  invoiceId: string;

  @OneToOne(() => MessInvoice, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'invoice_id' })
  invoice: MessInvoice;

  @Column({
    name: 'responsible_department',
    type: 'varchar',
    length: 40,
    default: ResponsibleDepartment.ACCOUNTS_DEPARTMENT,
  })
  responsibleDepartment: ResponsibleDepartment;

  @Column({ name: 'authorized_by_name', type: 'varchar', length: 150 })
  authorizedByName: string;

  @Column({ name: 'recorded_by_user_id', type: 'uuid' })
  recordedByUserId: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'recorded_by_user_id' })
  recordedByUser: User;

  @Column({ name: 'payment_channel', type: 'varchar', length: 30 })
  paymentChannel: PaymentChannel;

  @Column({ name: 'bank_transaction_ref', type: 'varchar', length: 100 })
  bankTransactionRef: string;

  @Column({ name: 'amount_verified', type: 'numeric', precision: 12, scale: 2 })
  amountVerified: string;

  @Column({ name: 'paid_at', type: 'timestamptz' })
  paidAt: Date;

  @Column({ name: 'verified_at', type: 'timestamptz' })
  verifiedAt: Date;

  @Column({ name: 'remarks', type: 'text', nullable: true })
  remarks: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
