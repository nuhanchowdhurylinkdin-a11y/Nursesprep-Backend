import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Exam } from './entity/exam.entity';
import { In, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { CreateExamDto } from './dto/create.exam.dto';
import { Question } from 'src/questions/entity/question.entity';
import { Users } from 'src/users/entities/users.entity';
import { NotificationService } from 'src/notification/notification.service';

@Injectable()
export class ExamService {
    constructor(
        @InjectRepository(Exam)
        private readonly examRepository: Repository<Exam>,
        @InjectRepository(Question)
        private readonly questionRepository: Repository<Question>,
        @InjectRepository(Users)
        private readonly usersRepository: Repository<Users>,
        private readonly notificationService: NotificationService,
    ) { }

    async createExam(dto: CreateExamDto): Promise<any> {
        const { questionIds, categoryId, topicId, ...examData } = dto; // Destructuring the DTO to extract exam data and related IDs

        const questions = await this.questionRepository.find({
            where: { id: In(questionIds) } // Fetching questions based on provided IDs
        });

        if (questions.length !== questionIds.length) {
            throw new BadRequestException('One or more Question IDs are invalid.'); // Validating if all question IDs are valid
        }

        const newExam = this.examRepository.create({
            title: dto.title, // Setting the exam title
            description: dto.description, // Setting the exam description
            license_type: dto.licenseType, // Setting the license type
            total_questions: dto.totalQuestions, // Setting the total number of questions
            time_limit: dto.time_limit, // Setting the time limit for the exam
            passing_score: dto.passingScore, // Setting the passing score
            category: categoryId ? { id: categoryId } : null, // Linking the category if provided
            topic: topicId ? { id: topicId } : null, // Linking the topic if provided
            questions: questions, // Associating the fetched questions with the exam
        } as any); // Type assertion to bypass strict type checking for relations

        try {
            const exam = await this.examRepository.save(newExam) as any;

            const students = await this.usersRepository.find({
                where: { role: 'student' },
                select: ['id', 'fcm_token'],
            });
            if (students.length) {
                this.notificationService.sendToMultiple({
                    userIds: students.map(s => s.id),
                    fcmTokens: students.filter(s => s.fcm_token).map(s => s.fcm_token),
                    title: 'New Exam Available',
                    body: `"${dto.title}" is now available. Test your knowledge!`,
                    type: 'new_exam',
                    data: { examId: exam.id, title: dto.title },
                });
            }

            return {
                message: 'Exam created successfully',
                examId: exam.id,
            };
        } catch (error: any) {
            throw new BadRequestException('Failed to create exam: ' + error.message);
        }
    }

    async findAllExams(
        page: number = 1, // Default page number
        limit: number = 10, // Default limit of items per page
        licenseType?: string, // Optional filter for license type
        categoryId?: string, // Optional filter for category ID
        topicId?: string, // Optional filter for topic ID
        difficultyId?: string // Optional filter for difficulty level
    ) {
        const skip = (page - 1) * limit; // Calculating the number of items to skip for pagination

        const query = this.examRepository.createQueryBuilder('exam')
            .leftJoinAndSelect('exam.category', 'category') // Joining the category relation
            .leftJoinAndSelect('exam.topic', 'topic')       // Joining the topic relation
            .leftJoinAndSelect('exam.questions', 'questions') // Joining the questions relation
            .leftJoinAndSelect('questions.difficulty', 'difficulty'); // Joining the difficulty relation

        if (licenseType) {
            query.andWhere('exam.license_type = :licenseType', { licenseType }); // Filtering by license type if provided
        }

        if (categoryId) {
            query.andWhere('category.id = :categoryId', { categoryId }); // Filtering by category ID if provided
        }

        if (topicId) {
            query.andWhere('topic.id = :topicId', { topicId }); // Filtering by topic ID if provided
        }

        if (difficultyId) {
            query.andWhere('difficulty.id = :difficultyId', { difficultyId }); // Filtering by difficulty level if provided
        }

        const [data, total] = await query
            .orderBy('exam.created_at', 'DESC') // Ordering exams by creation date in descending order
            .skip(skip) // Skipping items for pagination
            .take(limit) // Limiting the number of items per page
            .getManyAndCount(); // Fetching the exams and the total count

        return {
            data, // Returning the fetched exams
            meta: {
                total, // Total number of exams
                page, // Current page number
                last_page: Math.ceil(total / limit), // Calculating the last page number
                has_next_page: page < Math.ceil(total / limit), // Checking if there is a next page
                has_prev_page: page > 1, // Checking if there is a previous page
            },
        };
    }

    async findExamById(id: string): Promise<any> {
        const exam = await this.examRepository.findOne({
            where: { id },
            relations: ['category', 'topic', 'questions', 'questions.difficulty'],
        });

        if (!exam) {
            throw new NotFoundException('Exam not found');
        }

        return {
            message: 'Exam fetched successfully',
            data: exam,
        };
    }

    async updateExamDetails(id: string, dto: Partial<CreateExamDto>): Promise<any> {
        const exam = await this.examRepository.findOne({ where: { id } });
        if (!exam) throw new BadRequestException('Exam not found');

        if (dto.title) exam.title = dto.title;
        if (dto.description) exam.description = dto.description;
        if (dto.licenseType) exam.license_type = dto.licenseType;
        if (dto.totalQuestions) exam.total_questions = dto.totalQuestions;
        if (dto.time_limit) exam.time_limit = dto.time_limit;
        if (dto.passingScore) exam.passing_score = dto.passingScore;

        if (dto.categoryId) exam.category = { id: dto.categoryId } as any;
        if (dto.topicId) exam.topic = { id: dto.topicId } as any;

        const editedExam = await this.examRepository.save(exam);
        return {
            message: 'Exam details updated successfully', // Success message
            examId: editedExam.id, // Returning the ID of the updated exam
        }
    }

    async addQuestionsToExam(examId: string, questionIds: string[]): Promise<any> {
        const exam = await this.examRepository.findOne({
            where: { id: examId },
            relations: ['questions']
        });
        if (!exam) throw new BadRequestException('Exam not found');

        const newQuestions = await this.questionRepository.find({
            where: { id: In(questionIds) }
        });

        const existingIds = exam.questions.map(q => q.id);
        const uniqueNewQuestions = newQuestions.filter(q => !existingIds.includes(q.id));

        exam.questions = [...exam.questions, ...uniqueNewQuestions];
        return await this.examRepository.save(exam);
    }

    async removeQuestionsFromExam(examId: string, questionIds: string[]): Promise<any> {
        const exam = await this.examRepository.findOne({
            where: { id: examId },
            relations: ['questions']
        });
        if (!exam) throw new BadRequestException('Exam not found');

        exam.questions = exam.questions.filter(q => !questionIds.includes(q.id));

        return await this.examRepository.save(exam);
    }
}
