import { LicenseType } from 'src/common/enums/license-type.enum';
import { Category } from 'src/questions/entity/category.entity';
import { Topic } from 'src/questions/entity/topic.entity';
import { Users } from 'src/users/entities/users.entity';
import {
    Column,
    CreateDateColumn,
    Entity,
    JoinColumn,
    ManyToOne,
    OneToMany,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from 'typeorm';
import { LibraryEvent } from './library-event.entity';
import { LibraryVersion } from './library-version.entity';

@Entity({ name: 'library_materials' })
export class LibraryMaterial {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Column({ type: 'varchar', length: 255 })
    title!: string;

    @Column({ type: 'text', nullable: true })
    description?: string;

    @Column({ type: 'enum', enum: LicenseType })
    license_type!: LicenseType;

    @ManyToOne(() => Category, { nullable: false })
    @JoinColumn({ name: 'category_id' })
    category!: Category;

    @ManyToOne(() => Topic, { nullable: false })
    @JoinColumn({ name: 'topic_id' })
    topic!: Topic;

    @Column({ type: 'boolean', default: true })
    status!: boolean;

    @ManyToOne(() => LibraryVersion, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'current_version_id' })
    current_version?: LibraryVersion;

    @ManyToOne(() => Users, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'created_by_id' })
    created_by?: Users;

    @OneToMany(() => LibraryVersion, (version) => version.material)
    versions!: LibraryVersion[];

    @OneToMany(() => LibraryEvent, (event) => event.material)
    events!: LibraryEvent[];

    @CreateDateColumn()
    created_at!: Date;

    @UpdateDateColumn()
    updated_at!: Date;
}
