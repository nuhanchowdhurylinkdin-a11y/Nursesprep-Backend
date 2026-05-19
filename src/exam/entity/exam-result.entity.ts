import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Users } from 'src/users/entities/users.entity';
import { Exam } from './exam.entity';

@Entity({ name: 'exam_results' })
export class ExamResult {
	@PrimaryGeneratedColumn('uuid')
	id!: string;

	@ManyToOne(() => Users, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'userId' })
	user!: Users;

	@Column()
	userId!: string;

	@ManyToOne(() => Exam, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'examId' })
	exam!: Exam;

	@Column()
	examId!: string;

	@Column({ type: 'int' })
	score!: number;

	@Column({ type: 'varchar', length: 10 })
	result!: 'Pass' | 'Fail';

	@CreateDateColumn({ type: 'timestamp' })
	date_taken!: Date;

	@Column({ type: 'int', nullable: true })
	time_spent_minutes?: number;

	@Column({ type: 'int' })
	total_questions!: number;

	@Column({ type: 'int' })
	correct_answers!: number;
}
