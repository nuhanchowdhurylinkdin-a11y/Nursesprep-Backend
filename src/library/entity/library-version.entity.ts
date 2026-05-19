import { Users } from 'src/users/entities/users.entity';
import {
    Column,
    CreateDateColumn,
    Entity,
    Index,
    JoinColumn,
    ManyToOne,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from 'typeorm';
import { LibraryMaterial } from './library-material.entity';

@Entity({ name: 'library_versions' })
@Index(['material', 'version_no'], { unique: true })
export class LibraryVersion {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @ManyToOne(() => LibraryMaterial, (material) => material.versions, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'material_id' })
    material!: LibraryMaterial;

    @Column({ type: 'int' })
    version_no!: number;

    @Column({ type: 'varchar', length: 255 })
    file_name!: string;

    @Column({ type: 'text' })
    file_url!: string;

    @Column({ type: 'varchar', length: 255 })
    cloudinary_public_id!: string;

    @Column({ type: 'bigint', nullable: true })
    file_size_bytes?: string;

    @Column({ type: 'int', nullable: true })
    page_count?: number;

    @Column({ type: 'boolean', default: false })
    is_active_version!: boolean;

    @ManyToOne(() => Users, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'uploaded_by_id' })
    uploaded_by?: Users;

    @Column({ type: 'timestamp', nullable: true })
    archived_at?: Date;

    @CreateDateColumn()
    created_at!: Date;

    @UpdateDateColumn()
    updated_at!: Date;
}
