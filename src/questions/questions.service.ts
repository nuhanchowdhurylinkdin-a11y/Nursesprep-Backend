import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as fs from 'fs';
import { Question } from './entity/question.entity';
import * as csv from 'fast-csv';
import { UploadProgressGateway } from './upload-progress.gateway';
import { Topic } from './entity/topic.entity';
import { Category } from './entity/category.entity';
import { Difficulty } from './entity/difficulty.entity';
import { License } from './entity/license.entity';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { UpdateQuestionDto } from './dto/update-question.dto';

@Injectable()
export class QuestionsService {
    constructor(
        @InjectQueue('csv-upload-queue') private readonly csvQueue: Queue,
        @InjectRepository(Question)
        private readonly questionRepository: Repository<Question>,
        @InjectRepository(Category)
        private readonly categoryRepository: Repository<Category>,
        @InjectRepository(Topic)
        private readonly topicRepository: Repository<Topic>,
        @InjectRepository(Difficulty)
        private readonly difficultyRepository: Repository<Difficulty>,
        @InjectRepository(License)
        private readonly licenseRepository: Repository<License>,
        private readonly progressGateway: UploadProgressGateway
    ) { }

    async addCsvJobToQueue(filePath: string, userId: string) {
        await this.csvQueue.add('process-csv', { filePath, userId }, {
            removeOnComplete: true,
            attempts: 3,
            backoff: 5000,
        });

        return {
            message: 'File uploaded. Background processing started.',
            userId,
        };
    }

    // Processes a large CSV file and inserts questions into the database in batches
    async processLargeCsv(filePath: string, userId: string): Promise<any> {
        if (!fs.existsSync(filePath)) throw new Error('File not found: ' + filePath);

        const lastQuestion = await this.questionRepository
            .createQueryBuilder('q')
            .select('q.question_id', 'question_id')
            .orderBy("CAST(SUBSTRING(q.question_id, 3) AS INTEGER)", 'DESC')
            .limit(1)
            .getRawOne();

        let currentIdCount = 0;
        if (lastQuestion?.question_id) {
            currentIdCount = parseInt(lastQuestion.question_id.replace('Q-', ''), 10) || 0;
        }

        const [categories, topics, difficulties, licenses] = await Promise.all([
            this.categoryRepository.find(),
            this.topicRepository.find(),
            this.difficultyRepository.find(),
            this.licenseRepository.find(),
        ]);

        const categoryMap = new Map(categories.map(c => [c.category_name.toLowerCase(), c]));
        const topicMap = new Map(topics.map(t => [t.topic_name.toLowerCase(), t]));
        const difficultyMap = new Map(difficulties.map(d => [d.level_name.toLowerCase(), d]));
        const licenseMap = new Map(licenses.map(l => [l.license_name.toLowerCase(), l]));

        const getEntity = async (repo: any, map: Map<string, any>, val: string, field: string) => {
            if (!val?.trim()) return null;
            const key = val.trim().toLowerCase();
            if (map.has(key)) return map.get(key);
            let entity = await repo.findOne({ where: { [field]: val.trim() } });
            if (!entity) entity = await repo.save(repo.create({ [field]: val.trim() }));
            map.set(key, entity);
            return entity;
        };

        const allRows = await new Promise<any[]>((resolve, reject) => {
            const rows: any[] = [];
            fs.createReadStream(filePath)
                .pipe(csv.parse({ headers: true, trim: true }))
                .on('data', (row) => rows.push(row))
                .on('end', () => resolve(rows))
                .on('error', reject);
        });

        const totalRows = allRows.length;
        const batchSize = 500;
        let totalCount = 0;

        try {
            for (let i = 0; i < allRows.length; i += batchSize) {
                const chunk = allRows.slice(i, i + batchSize);
                const batch: any[] = [];

                for (const row of chunk) {
                    currentIdCount++;
                    totalCount++;

                    const category = await getEntity(this.categoryRepository, categoryMap, row.category, 'category_name');
                    const topic = await getEntity(this.topicRepository, topicMap, row.topic, 'topic_name');
                    const difficulty = await getEntity(this.difficultyRepository, difficultyMap, row.difficulty, 'level_name');
                    const license = await getEntity(this.licenseRepository, licenseMap, row.license, 'license_name');

                    batch.push({
                        question_id: `Q-${currentIdCount.toString().padStart(7, '0')}`,
                        category, topic, difficulty, license,
                        question_text: row.question_text,
                        question_type: row.question_type,
                        option_a: row.option_a,
                        option_b: row.option_b,
                        option_c: row.option_c,
                        option_d: row.option_d,
                        correct_answers: row.correct_answers ? row.correct_answers.split(',') : [],
                        explanation_main: row.explanation_main,
                        rationale_a: row.rationale_a,
                        rationale_b: row.rationale_b,
                        rationale_c: row.rationale_c,
                        rationale_d: row.rationale_d,
                        status: row.status?.toLowerCase() === 'active',
                    });
                }

                await this.questionRepository.save(batch);

                const progress = Math.round((totalCount / totalRows) * 100);
                this.progressGateway.sendProgress(userId, progress);
            }

            if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
            this.progressGateway.sendProgress(userId, 100);

            return {
                success: true,
                total: totalCount,
                last_id: `Q-${currentIdCount.toString().padStart(7, '0')}`,
            };

        } catch (error) {
            if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
            throw error;
        }
    }

    // Retrieves all questions sorted by their ID with pagination
    async findAllSorted(
        page: number = 1,
        limit: number = 10,
        licenseName?: string,
        categoryName?: string,
        topicName?: string,
        difficultyName?: string
    ) {
        const query = this.questionRepository.createQueryBuilder('question')
            .leftJoinAndSelect('question.license', 'license')
            .leftJoinAndSelect('question.category', 'category')
            .leftJoinAndSelect('question.topic', 'topic')
            .leftJoinAndSelect('question.difficulty', 'difficulty');

        if (licenseName) {
            query.andWhere('license.license_name = :licenseName', { licenseName });
        }

        if (categoryName) {
            query.andWhere('category.category_name = :categoryName', { categoryName });
        }

        if (topicName) {
            query.andWhere('topic.topic_name = :topicName', { topicName });
        }

        if (difficultyName) {
            query.andWhere('difficulty.level_name = :difficultyName', { difficultyName });
        }

        const [data, total] = await query
            .orderBy('question.question_id', 'ASC')
            .skip((page - 1) * limit)
            .take(limit)
            .getManyAndCount();

        return {
            data,
            meta: {
                total,
                page,
                last_page: Math.ceil(total / limit),
            },
        };
    }

    // Retrieves all categories, topics, and difficulties
    async getAllCategoriesAndTopics() {
        const categories = await this.categoryRepository.find(); // Fetch all categories
        const topics = await this.topicRepository.find(); // Fetch all topics
        const difficulties = await this.difficultyRepository.find(); // Fetch all difficulties
        const licenses = await this.licenseRepository.find(); // Fetch all licenses
        if (topics.length === 0) throw new BadRequestException('No topics found'); // Throw error if no topics found
        if (categories.length === 0) throw new BadRequestException('No categories found'); // Throw error if no categories found
        if (difficulties.length === 0) throw new BadRequestException('No difficulties found'); // Throw error if no difficulties found
        if (licenses.length === 0) throw new BadRequestException('No licenses found'); // Throw error if no licenses found
        return { categories, topics, difficulties, licenses }; // Return the fetched data
    }



    async findQuestionById(id: string): Promise<any> {
        const question = await this.questionRepository.findOne({
            where: { id },
            relations: ['category', 'topic', 'difficulty', 'license'],
        });

        if (!question) {
            throw new NotFoundException('Question not found');
        }

        return {
            message: 'Question fetched successfully',
            data: question,
        };
    }

    async updateQuestion(id: string, updateDto: UpdateQuestionDto): Promise<Question> {
        const question = await this.questionRepository.findOne({
            where: { id },
            relations: ['category', 'topic', 'difficulty', 'license'],
        });
        if (!question) throw new NotFoundException('Question not found');

        if (updateDto.categoryId) {
            const category = await this.categoryRepository.findOneBy({ id: updateDto.categoryId });
            if (!category) throw new NotFoundException('Category not found');
            question.category = category;
        }

        if (updateDto.topicId) {
            const topic = await this.topicRepository.findOneBy({ id: updateDto.topicId });
            if (!topic) throw new NotFoundException('Topic not found');
            question.topic = topic;
        }

        if (updateDto.difficultyId) {
            const difficulty = await this.difficultyRepository.findOneBy({ id: updateDto.difficultyId });
            if (!difficulty) throw new NotFoundException('Difficulty not found');
            question.difficulty = difficulty;
        }

        if (updateDto.licenseId) {
            const license = await this.licenseRepository.findOneBy({ id: updateDto.licenseId });
            if (!license) throw new NotFoundException('License not found');
            question.license = license;
        }

        // ── Scalar fields ──
        if (updateDto.question_text !== undefined) question.question_text = updateDto.question_text;
        if (updateDto.question_type !== undefined) question.question_type = updateDto.question_type;
        if (updateDto.option_a !== undefined) question.option_a = updateDto.option_a;
        if (updateDto.option_b !== undefined) question.option_b = updateDto.option_b;
        if (updateDto.option_c !== undefined) question.option_c = updateDto.option_c;
        if (updateDto.option_d !== undefined) question.option_d = updateDto.option_d;
        if (updateDto.correct_answers !== undefined) question.correct_answers = updateDto.correct_answers;
        if (updateDto.explanation_main !== undefined) question.explanation_main = updateDto.explanation_main;
        if (updateDto.rationale_a !== undefined) question.rationale_a = updateDto.rationale_a;
        if (updateDto.rationale_b !== undefined) question.rationale_b = updateDto.rationale_b;
        if (updateDto.rationale_c !== undefined) question.rationale_c = updateDto.rationale_c;
        if (updateDto.rationale_d !== undefined) question.rationale_d = updateDto.rationale_d;
        if (updateDto.status !== undefined) question.status = updateDto.status;

        return this.questionRepository.save(question);
    }

    // Helper — find or create entity (category/topic/difficulty/license)
    private async getEntity(repo: Repository<any>, field: string, value: string) {
        const existing = await repo.findOne({ where: { [field]: value.trim() } });
        if (existing) return existing;
        return repo.save(repo.create({ [field]: value.trim() }));
    }
}
