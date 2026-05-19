import {
  Entity, PrimaryGeneratedColumn, Column,
  ManyToOne, CreateDateColumn, UpdateDateColumn, JoinColumn
} from 'typeorm';
import { Users } from 'src/users/entities/users.entity';
import { Subscription } from 'src/subscription/entity/subscription.entity';

export enum FailedPaymentStatus {
  PENDING   = 'pending',
  RETRIED   = 'retried',
  RESOLVED  = 'resolved',
}

@Entity('failed_payments')
export class FailedPayment {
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
  error_type!: string; // e.g. "Insufficient Funds", "Card Declined"

  @Column({ type: 'varchar', nullable: true })
  stripe_payment_intent_id!: string;

  @Column({ type: 'int', default: 1 })
  attempts!: number;

  @Column({ type: 'int', default: 3 })
  max_attempts!: number;

  @Column({
    type: 'enum',
    enum: FailedPaymentStatus,
    default: FailedPaymentStatus.PENDING,
  })
  status!: FailedPaymentStatus;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}