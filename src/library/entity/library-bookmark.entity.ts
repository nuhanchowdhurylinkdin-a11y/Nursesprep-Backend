import { Users } from 'src/users/entities/users.entity';
import {
    CreateDateColumn,
    Entity,
    Index,
    JoinColumn,
    ManyToOne,
    PrimaryGeneratedColumn,
} from 'typeorm';
import { LibraryMaterial } from './library-material.entity';

@Entity({ name: 'library_bookmarks' })
@Index(['user', 'material'], { unique: true })
export class LibraryBookmark {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @ManyToOne(() => Users, { nullable: false, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user!: Users;

    @ManyToOne(() => LibraryMaterial, { nullable: false, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'material_id' })
    material!: LibraryMaterial;

    @CreateDateColumn()
    created_at!: Date;
}
