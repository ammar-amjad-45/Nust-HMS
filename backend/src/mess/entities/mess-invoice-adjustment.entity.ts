import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { MessInvoice } from './mess-invoice.entity';

@Entity({ name: 'mess_invoice_adjustments' })
@Index('idx_mess_invoice_adjustments_invoice_id', ['invoiceId'])
export class MessInvoiceAdjustment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'invoice_id', type: 'uuid' })
  invoiceId: string;

  @ManyToOne(() => MessInvoice, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'invoice_id' })
  invoice: MessInvoice;

  @Column({ name: 'adjusted_by_user_id', type: 'uuid' })
  adjustedByUserId: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'adjusted_by_user_id' })
  adjustedByUser: User;

  @Column({ name: 'amount_delta', type: 'numeric', precision: 12, scale: 2 })
  amountDelta: string;

  @Column({
    name: 'previous_total_payable',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  previousTotalPayable: string;

  @Column({
    name: 'new_total_payable',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  newTotalPayable: string;

  @Column({ name: 'reason', type: 'text' })
  reason: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
