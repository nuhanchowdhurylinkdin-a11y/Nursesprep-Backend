import {
  Entity, PrimaryGeneratedColumn, Column,
  ManyToOne, CreateDateColumn, UpdateDateColumn, JoinColumn
} from 'typeorm';
import { Users } from 'src/users/entities/users.entity';
import { Subscription } from 'src/subscription/entity/subscription.entity';

export enum RefundStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  PROCESSED = 'processed',
  REJECTED = 'rejected',
}

@Entity('refunds')
export class Refund {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => Users, { eager: true })
  @JoinColumn({ name: 'user_id' })
  user!: Users;

  @ManyToOne(() => Subscription, { eager: true, nullable: true })
  @JoinColumn({ name: 'subscription_id' })
  subscription!: Subscription;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  amount!: number;

  @Column({ type: 'varchar', length: 255 })
  reason!: string;

  @Column({ type: 'text', nullable: true })
  notes!: string;

  @Column({
    type: 'enum',
    enum: RefundStatus,
    default: RefundStatus.PENDING,
  })
  status!: RefundStatus;

  // Stripe refund ID after processing
  @Column({ type: 'varchar', nullable: true })
  stripe_refund_id!: string;

  // Stripe payment intent that is being refunded
  @Column({ type: 'varchar', nullable: true })
  stripe_payment_intent_id!: string;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}