import { LicenseType } from 'src/common/enums/license-type.enum';
import { Exam } from 'src/exam/entity/exam.entity';
import { Category } from 'src/questions/entity/category.entity';
import { Difficulty } from 'src/questions/entity/difficulty.entity';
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
import { PracticeMode } from '../enums/practice-mode.enum';
import { PracticeSessionStatus } from '../enums/practice-session-status.enum';
import { PracticeSessionQuestion } from './practice-session-question.entity';

@Entity({ name: 'practice_sessions' })
export class PracticeSession {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @ManyToOne(() => Users, { nullable: false, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user!: Users;

    @Column({ type: 'enum', enum: PracticeMode })
    mode!: PracticeMode;

    @Column({ type: 'enum', enum: PracticeSessionStatus, default: PracticeSessionStatus.IN_PROGRESS })
    status!: PracticeSessionStatus;

    @Column({ type: 'enum', enum: LicenseType, nullable: true })
    license_type?: LicenseType;

    @ManyToOne(() => Category, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'category_id' })
    category?: Category;

    @ManyToOne(() => Topic, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'topic_id' })
    topic?: Topic;

    @ManyToOne(() => Difficulty, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'difficulty_id' })
    difficulty?: Difficulty;

    @ManyToOne(() => Exam, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'exam_id' })
    exam?: Exam;

    @Column({ type: 'int', default: 0 })
    total_questions!: number;

    @Column({ type: 'int', default: 0 })
    answered_questions!: number;

    @Column({ type: 'int', default: 0 })
    correct_count!: number;

    @Column({ type: 'int', default: 0 })
    incorrect_count!: number;

    @Column({ type: 'float', default: 0 })
    score_percentage!: number;

    @Column({ type: 'boolean', nullable: true })
    passed?: boolean;

    @Column({ type: 'int', nullable: true })
    time_limit_minutes?: number;

    @Column({ type: 'int', nullable: true })
    time_taken_seconds?: number;

    @Column({ type: 'boolean', default: false })
    randomize!: boolean;

    @Column({ type: 'timestamp', nullable: true })
    started_at?: Date;

    @Column({ type: 'timestamp', nullable: true })
    submitted_at?: Date;

    @OneToMany(() => PracticeSessionQuestion, (sessionQuestion) => sessionQuestion.session)
    session_questions!: PracticeSessionQuestion[];

    @CreateDateColumn()
    created_at!: Date;

    @UpdateDateColumn()
    updated_at!: Date;
}
