import { RefreshToken } from "src/auth/entity/refresh-token.entity";
import { License } from "src/questions/entity/license.entity";
import { Subscription } from "src/subscription/entity/subscription.entity";
import { Column, CreateDateColumn, DeleteDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, OneToOne, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

@Entity({ name: 'users' })
export class Users {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Column({ type: 'varchar', length: 255, nullable: true })
    fullName!: string;

    @Column({ type: 'varchar', length: 255, nullable: false, unique: true })
    email!: string;

    @Column({ type: 'varchar', nullable: true, select: false })
    passwordHash?: string;

    @Column({
        type: 'enum',
        enum: ['super_admin', 'student'],
        default: 'student',
        nullable: false
    })
    role!: string;

    @Column({
        type: 'enum',
        enum: ['email', 'google', 'apple'],
        default: 'email',
        nullable: false
    })
    auth_provider!: string;

    @Column({ type: 'varchar', length: 255, nullable: true, unique: true })
    firebase_uid?: string;

    @ManyToOne(() => License, { nullable: true, eager: true })
    @JoinColumn({ name: 'license_id' })
    license_type?: License;

    @Column({ type: 'varchar', length: 500, nullable: true })
    avatar_url?: string;

    @Column({ type: 'boolean', default: false, nullable: false })
    is_2fa_enabled!: boolean;

    @Column({ type: 'timestamp', nullable: true })
    lastActive?: Date;

    @Column({
        type: 'enum',
        enum: ['web', 'ios', 'android'],
        default: 'web',
        nullable: true
    })
    platform?: string;

    @CreateDateColumn({ type: 'timestamp' })
    created_at!: Date;

    @UpdateDateColumn({
        type: 'timestamp',
        onUpdate: 'CURRENT_TIMESTAMP(6)'
    })
    updated_at!: Date;

    @DeleteDateColumn({ type: 'timestamp', nullable: true })
    deleted_at?: Date;

    @Column({ type: 'boolean', default: false })
    isEmailVerified!: boolean;

    @Column({ type: 'timestamp', nullable: true })
    lastLoginAt?: Date;

    @Column({ type: 'varchar', length: 45, nullable: true })
    lastLoginIp?: string;

    @Column({ type: 'varchar', nullable: true })
    fcm_token: string;

    @Column({ type: 'int', default: 50 })
    practice_daily_goal!: number;

    @OneToMany(() => RefreshToken, (token) => token.user)
    refreshTokens!: RefreshToken[];

    @OneToMany(() => Subscription, (sub) => sub.user)
    subscriptions!: Subscription[];
}