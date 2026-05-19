import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn } from "typeorm";
import { Question } from "./question.entity";

@Entity('licenses')
export class License {
    @PrimaryGeneratedColumn('uuid')
    id!: string

    @Column({ unique: true })
    license_name!: string;

    @OneToMany(() => Question, (question) => question.license) 
    questions!: Question[];

    @CreateDateColumn()
    created_at!: Date; // Timestamp for when the category was created
}