import { PlanInterval } from "src/common/enums/plan-interval.enum";
import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";
import { Subscription } from "./subscription.entity";

@Entity({ name: 'subscription_plans' })
export class SubscriptionPlan {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Column()
    name!: string;

    @Column({ type: 'decimal', precision: 10, scale: 2 })
    price!: number;

    @Column({ type: 'enum', enum: PlanInterval })
    plan_type!: PlanInterval;

    @Column({ type: 'int', default: 30 })
    duration_days!: number;

    @Column({ type: 'boolean', default: false })
    unlimited_practice_questions!: boolean;

    @Column({ type: 'boolean', default: false })
    mock_exams_simulator!: boolean;

    @Column({ type: 'boolean', default: false })
    full_study_library_access!: boolean;

    @Column({ type: 'boolean', default: false })
    performance_analytics!: boolean;

    @Column({ type: 'text' })
    description?: string;

    @Column({ type: 'text' })
    discount_badge_text?: string;

    @Column({ type: 'text' })
    stripe_price_id?: string;

    @Column({ type: 'boolean', default: true })
    is_active!: boolean;

    @CreateDateColumn({ type: 'timestamp' })
    created_at!: Date;

    @UpdateDateColumn({
        type: 'timestamp',
        onUpdate: 'CURRENT_TIMESTAMP(6)'
    })
    updated_at!: Date;

    @OneToMany(() => Subscription, (sub) => sub.plan)
    subscriptions!: Subscription[];
}