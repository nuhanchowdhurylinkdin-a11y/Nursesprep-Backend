import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn } from "typeorm";
import { Question } from "./question.entity";

@Entity('topics')
export class Topic {
    @PrimaryGeneratedColumn('uuid')
    id!: string; // Auto-generated UUID for each topic

    @Column({ unique: true })
    topic_name!: string; // Unique topic name

    @OneToMany(() => Question, (question) => question.topic)
    questions!: Question[];

    @CreateDateColumn()
    created_at!: Date; // Timestamp for when the topic was created
}