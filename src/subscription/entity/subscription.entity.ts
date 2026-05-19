import { Entity, PrimaryGeneratedColumn, Column, OneToOne, JoinColumn, CreateDateColumn, UpdateDateColumn, ManyToOne } from 'typeorm';
import { Users } from 'src/users/entities/users.entity';
import { PlanInterval } from 'src/common/enums/plan-interval.enum';
import { SubscriptionType } from 'src/common/enums/subscription-type.enum';
import { SubscriptionPlan } from './subscription-plan.entity';


@Entity({ name: 'subscriptions' })
export class Subscription {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @ManyToOne(() => SubscriptionPlan, (plan) => plan.subscriptions)
    @JoinColumn({ name: 'planId' })
    plan!: SubscriptionPlan;

    @Column({
        type: 'enum',
        enum: SubscriptionType,
        default: SubscriptionType.TRIALING,
        nullable: true
    })
    status?: string;

    @Column({ type: 'decimal', precision: 10, scale: 2 })
    amount!: number;

    @Column({ type: 'timestamp', nullable: true })
    start_date: Date;

    @Column({ type: 'timestamp', nullable: true })
    expiry_date: Date;

    @Column({ type: 'boolean', default: true })
    is_active!: boolean;

    @Column({ type: 'varchar', nullable: true })
    stripe_payment_intent_id!: string;

    @ManyToOne(() => Users, (user) => user.subscriptions, { onDelete: 'CASCADE' })
    user!: Users;

    @CreateDateColumn()
    created_at!: Date;

    @UpdateDateColumn()
    updated_at!: Date;
}