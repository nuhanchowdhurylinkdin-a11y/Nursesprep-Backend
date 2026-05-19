import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, JoinTable, ManyToMany, ManyToOne, JoinColumn } from 'typeorm';
import { Question } from '../../questions/entity/question.entity';
import { LicenseType } from 'src/common/enums/license-type.enum';
import { Category } from 'src/questions/entity/category.entity';
import { Topic } from 'src/questions/entity/topic.entity';

@Entity('exams')
export class Exam {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Column()
    title!: string;

    @Column({ type: 'text', nullable: true })
    description!: string;

    @Column({type: 'enum', enum: LicenseType, default: LicenseType.LPN})
    license_type!: string; // e.g., 'LPN', 'RN'

    // Category Relation
    @ManyToOne(() => Category, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'category_id' })
    category!: Category;

    // Topic Relation
    @ManyToOne(() => Topic, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'topic_id' })
    topic!: Topic;

    @Column()
    total_questions!: number;

    @Column()
    time_limit!: number; // In minutes

    @Column()
    passing_score!: number; // Percentage or points

    // Many-to-Many Relationship with Questions
    @ManyToMany(() => Question)
    @JoinTable({ name: 'exam_questions' }) // This creates a junction table
    questions!: Question[];

    @CreateDateColumn()
    created_at!: Date;

    @UpdateDateColumn()
    updated_at!: Date;
}