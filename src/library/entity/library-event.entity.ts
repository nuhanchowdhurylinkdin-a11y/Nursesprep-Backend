import { Users } from 'src/users/entities/users.entity';
import {
    Column,
    CreateDateColumn,
    Entity,
    JoinColumn,
    ManyToOne,
    PrimaryGeneratedColumn,
} from 'typeorm';
import { LibraryMaterial } from './library-material.entity';

export enum LibraryEventType {
    VIEW = 'VIEW',
    DOWNLOAD = 'DOWNLOAD',
    COMPLETE = 'COMPLETE',
}

@Entity({ name: 'library_events' })
export class LibraryEvent {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @ManyToOne(() => LibraryMaterial, (material) => material.events, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'material_id' })
    material!: LibraryMaterial;

    @ManyToOne(() => Users, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'user_id' })
    user?: Users;

    @Column({ type: 'enum', enum: LibraryEventType })
    event_type!: LibraryEventType;

    @CreateDateColumn()
    created_at!: Date;
}
