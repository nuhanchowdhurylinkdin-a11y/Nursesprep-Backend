// notification/entity/notification.entity.ts
import { Users } from 'src/users/entities/users.entity';
import {
    Column, CreateDateColumn, Entity,
    JoinColumn, ManyToOne, PrimaryGeneratedColumn
} from 'typeorm';

@Entity('notifications')
export class Notification {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @ManyToOne(() => Users, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user!: Users;

    @Column({ type: 'varchar' })
    title!: string;

    @Column({ type: 'text' })
    body!: string;

    @Column({ type: 'varchar', nullable: true })
    type?: string; // payment_success, refund_processed, etc.

    @Column({ type: 'json', nullable: true })
    data?: Record<string, string>;

    @Column({ type: 'boolean', default: false })
    is_read!: boolean;

    // Optional: Track who sent the notification (e.g., admin user ID) , null means system-generated and uuid means sent by admin user
    @Column({ type: 'uuid', nullable: true })
    sent_by?: string;

    @CreateDateColumn()
    created_at!: Date;
}