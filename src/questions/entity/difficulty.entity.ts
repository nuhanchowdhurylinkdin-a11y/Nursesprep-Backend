import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn } from "typeorm";
import { Question } from "./question.entity";

@Entity('difficulties')
export class Difficulty {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Column({ unique: true })
    level_name!: string;

    @OneToMany(() => Question, (question) => question.difficulty)
    questions!: Question[];

    @CreateDateColumn()
    created_at!: Date;
}