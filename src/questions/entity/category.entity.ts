import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn } from "typeorm";
import { Question } from "./question.entity";

@Entity('categories')
export class Category {
    @PrimaryGeneratedColumn('uuid')
    id!: string; // Auto-generated UUID

    @Column({ unique: true })
    category_name!: string; // Unique category name

    @OneToMany(() => Question, (question) => question.category)
    questions!: Question[];

    @CreateDateColumn()
    created_at!: Date; // Timestamp for when the category was created
}