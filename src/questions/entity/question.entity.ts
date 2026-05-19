import { Column, CreateDateColumn, Entity, ManyToMany, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";
import { Topic } from "./topic.entity";
import { Category } from "./category.entity";
import { Difficulty } from "./difficulty.entity";
import { License } from "./license.entity";
import { Exam } from "src/exam/entity/exam.entity";

@Entity('questions')
export class Question {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Column({ unique: true })
    question_id!: string;

    @ManyToOne(() => License, (license) => license.questions, { nullable: true })
    license!: License;

    @ManyToOne(() => Category, (category) => category.questions, { nullable: true })
    category!: Category;

    @ManyToOne(() => Topic, (topic) => topic.questions, { nullable: true })
    topic!: Topic;

    @ManyToOne(() => Difficulty, (difficulty) => difficulty.questions, { nullable: true })
    difficulty!: Difficulty;

    @Column({ type: 'text' })
    question_text!: string;

    @Column()
    question_type!: string;

    @Column({ type: 'text' })
    option_a!: string;

    @Column({ type: 'text' })
    option_b!: string;

    @Column({ type: 'text' })
    option_c!: string;

    @Column({ type: 'text' })
    option_d!: string;

    @Column({ type: 'simple-array' })
    correct_answers!: string[];

    @Column({ type: 'text', nullable: true })
    explanation_main!: string;

    @Column({ type: 'text', nullable: true })
    rationale_a!: string;

    @Column({ type: 'text', nullable: true })
    rationale_b!: string;

    @Column({ type: 'text', nullable: true })
    rationale_c!: string;

    @Column({ type: 'text', nullable: true })
    rationale_d!: string;

    @Column({ default: true })
    status!: boolean;

    @ManyToMany(() => Exam, (exam) => exam.questions)
    exams!: Exam[];

    @CreateDateColumn()
    created_at!: Date;

    @UpdateDateColumn()
    updated_at!: Date;
}