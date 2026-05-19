import { Question } from 'src/questions/entity/question.entity';
import {
    Column,
    CreateDateColumn,
    Entity,
    JoinColumn,
    ManyToOne,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from 'typeorm';
import { PracticeSession } from './practice-session.entity';

@Entity({ name: 'practice_session_questions' })
export class PracticeSessionQuestion {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @ManyToOne(() => PracticeSession, (session) => session.session_questions, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'session_id' })
    session!: PracticeSession;

    @ManyToOne(() => Question, { nullable: false, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'question_id' })
    question!: Question;

    @Column({ type: 'int' })
    order_index!: number;

    @Column({ type: 'simple-array', nullable: true })
    selected_answers?: string[];

    @Column({ type: 'boolean', nullable: true })
    is_correct?: boolean;

    @Column({ type: 'timestamp', nullable: true })
    answered_at?: Date;

    @CreateDateColumn()
    created_at!: Date;

    @UpdateDateColumn()
    updated_at!: Date;
}
