import { Users } from "src/users/entities/users.entity";
import { Column, CreateDateColumn, Entity, ManyToOne, PrimaryGeneratedColumn } from "typeorm";

@Entity({ name: 'sessions' })
export class RefreshToken {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({type: 'text'})
    token!: string;

    @Column({ default: false })
    revoked!: boolean;

    @CreateDateColumn()
    createdAt!: Date;

    @CreateDateColumn()
    updatedAt!: Date;

    @ManyToOne(() => Users, (user) => user.refreshTokens, { onDelete: 'CASCADE' })
    user!: Users;
}