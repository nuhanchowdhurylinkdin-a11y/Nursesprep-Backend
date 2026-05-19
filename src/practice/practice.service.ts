import {
    BadRequestException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ExamResult } from 'src/exam/entity/exam-result.entity';
import { Exam } from 'src/exam/entity/exam.entity';
import { Category } from 'src/questions/entity/category.entity';
import { Difficulty } from 'src/questions/entity/difficulty.entity';
import { License } from 'src/questions/entity/license.entity';
import { Question } from 'src/questions/entity/question.entity';
import { Topic } from 'src/questions/entity/topic.entity';
import { Users } from 'src/users/entities/users.entity';
import { In, Repository } from 'typeorm';
import { PracticeExamQueryDto } from './dto/practice-exam-query.dto';
import { PracticeHistoryQueryDto } from './dto/practice-history-query.dto';
import { PerformanceDetailsQueryDto } from './dto/performance-details-query.dto';
import { PracticeTrendQueryDto } from './dto/practice-trend-query.dto';
import { SavePracticeAnswerDto } from './dto/save-practice-answer.dto';
import { StartPracticeSessionDto } from './dto/start-practice-session.dto';
import { TopicMasteryQueryDto } from './dto/topic-mastery-query.dto';
import { UpdateDailyGoalDto } from './dto/update-daily-goal.dto';
import { UiPracticeHistoryQueryDto } from './dto/ui-practice-history-query.dto';
import { UiPracticeTrendQueryDto } from './dto/ui-practice-trend-query.dto';
import { PracticeMode } from './enums/practice-mode.enum';
import { PracticeSessionStatus } from './enums/practice-session-status.enum';
import { PracticeSessionQuestion } from './entity/practice-session-question.entity';
import { PracticeSession } from './entity/practice-session.entity';
import { LicenseType } from 'src/common/enums/license-type.enum';
import { NotificationService } from 'src/notification/notification.service';
import { Cron } from '@nestjs/schedule';
import { LessThan, MoreThan } from 'typeorm';

@Injectable()
export class PracticeService {
    constructor(
        @InjectRepository(PracticeSession)
        private readonly sessionRepository: Repository<PracticeSession>,
        @InjectRepository(PracticeSessionQuestion)
        private readonly sessionQuestionRepository: Repository<PracticeSessionQuestion>,
        @InjectRepository(ExamResult)
        private readonly examResultRepository: Repository<ExamResult>,
        @InjectRepository(Question)
        private readonly questionRepository: Repository<Question>,
        @InjectRepository(Exam)
        private readonly examRepository: Repository<Exam>,
        @InjectRepository(Category)
        private readonly categoryRepository: Repository<Category>,
        @InjectRepository(Topic)
        private readonly topicRepository: Repository<Topic>,
        @InjectRepository(Difficulty)
        private readonly difficultyRepository: Repository<Difficulty>,
        @InjectRepository(License)
        private readonly licenseRepository: Repository<License>,
        @InjectRepository(Users)
        private readonly userRepository: Repository<Users>,
        private readonly notificationService: NotificationService,
    ) { }

    private normalizeAnswers(values: string[]): string[] {
        return Array.from(
            new Set(values.map((item) => item.trim().toUpperCase()).filter(Boolean)),
        ).sort();
    }

    private areAnswersEqual(selected: string[], correct: string[]): boolean {
        const normalizedSelected = this.normalizeAnswers(selected);
        const normalizedCorrect = this.normalizeAnswers(correct);

        return JSON.stringify(normalizedSelected) === JSON.stringify(normalizedCorrect);
    }

    private async getUserOrFail(userId: string) {
        const user = await this.userRepository.findOne({ where: { id: userId } });
        if (!user) throw new NotFoundException('User not found');
        return user;
    }

    private async getFilterRelations(dto: StartPracticeSessionDto) {
        const [category, topic, difficulty] = await Promise.all([
            dto.category_id
                ? this.categoryRepository.findOne({ where: { id: dto.category_id } })
                : Promise.resolve(null),
            dto.topic_id
                ? this.topicRepository.findOne({ where: { id: dto.topic_id } })
                : Promise.resolve(null),
            dto.difficulty_id
                ? this.difficultyRepository.findOne({ where: { id: dto.difficulty_id } })
                : Promise.resolve(null),
        ]);

        if (dto.category_id && !category) throw new NotFoundException('Category not found');
        if (dto.topic_id && !topic) throw new NotFoundException('Topic not found');
        if (dto.difficulty_id && !difficulty) throw new NotFoundException('Difficulty not found');

        return {
            category: category || undefined,
            topic: topic || undefined,
            difficulty: difficulty || undefined,
        };
    }

    private async getLicense(user: Users) {
        if (!user.license_type) return null;

        return user.license_type;
    }

    private getUserLicenseType(user: Users): LicenseType | undefined {
        const licenseName = user.license_type?.license_name;
        if (!licenseName) return undefined;

        const normalized = licenseName.trim().toUpperCase();
        return Object.values(LicenseType).includes(normalized as LicenseType)
            ? (normalized as LicenseType)
            : undefined;
    }

    private sanitizeQuestion(
        sessionQuestion: PracticeSessionQuestion,
        includeAnswers = false,
        includeRationale = false,
    ) {
        const question = sessionQuestion.question;

        return {
            session_question_id: sessionQuestion.id,
            question_id: question.id,
            question_number: sessionQuestion.order_index,
            question_prompt: question.question_text,
            question_type: question.question_type,
            category: question.category
                ? {
                    id: question.category.id,
                    name: question.category.category_name,
                }
                : null,
            topic: question.topic
                ? {
                    id: question.topic.id,
                    name: question.topic.topic_name,
                }
                : null,
            difficulty: question.difficulty
                ? {
                    id: question.difficulty.id,
                    name: question.difficulty.level_name,
                }
                : null,
            options: [
                { key: 'A', text: question.option_a },
                { key: 'B', text: question.option_b },
                { key: 'C', text: question.option_c },
                { key: 'D', text: question.option_d },
            ],
            ...((includeAnswers || includeRationale)
                ? {
                    explanation_main: question.explanation_main,
                    rationales: {
                        option_a: question.rationale_a,
                        option_b: question.rationale_b,
                        option_c: question.rationale_c,
                        option_d: question.rationale_d,
                    },
                }
                : {}),
            ...(includeAnswers
                ? {
                    correct_answers: question.correct_answers,
                }
                : {}),
            selected_answers: sessionQuestion.selected_answers || [],
            is_correct: sessionQuestion.is_correct,
        };
    }

    private getQuestionOptionMap(question: Question) {
        return {
            A: question.option_a,
            B: question.option_b,
            C: question.option_c,
            D: question.option_d,
        };
    }

    private formatQuestionCardTitle(question: Question, orderIndex: number) {
        if (question.topic?.topic_name) {
            return `Q${orderIndex}: ${question.topic.topic_name}`;
        }

        const normalized = question.question_text.replace(/\s+/g, ' ').trim();
        const preview = normalized.split(' ').slice(0, 4).join(' ');
        return `Q${orderIndex}: ${preview}${normalized.split(' ').length > 4 ? '...' : ''}`;
    }

    private buildPerformanceBreakdownItem(item: PracticeSessionQuestion) {
        const question = item.question;
        const optionMap = this.getQuestionOptionMap(question);
        const selectedAnswers = item.selected_answers || [];
        const correctAnswers = question.correct_answers || [];
        const effectiveStatus = selectedAnswers.length === 0
            ? 'incorrect'
            : item.is_correct
                ? 'correct'
                : 'incorrect';

        const selectedAnswerCards = selectedAnswers.length > 0
            ? selectedAnswers.map((answerKey) => ({
                option_key: answerKey,
                option_text: optionMap[answerKey as keyof typeof optionMap] || '',
            }))
            : [];

        const correctAnswerCards = correctAnswers.map((answerKey) => ({
            option_key: answerKey,
            option_text: optionMap[answerKey as keyof typeof optionMap] || '',
        }));

        return {
            session_question_id: item.id,
            question_id: question.id,
            question_number: item.order_index,
            card_title: this.formatQuestionCardTitle(question, item.order_index),
            category_label: question.category?.category_name || null,
            topic_label: question.topic?.topic_name || null,
            review_status: effectiveStatus,
            is_correct: effectiveStatus === 'correct',
            is_expandable: true,
            question_prompt: question.question_text,
            answer_review: {
                your_selection: {
                    title: 'Your choice',
                    is_answered: selectedAnswers.length > 0,
                    state: selectedAnswers.length === 0 ? 'unanswered' : effectiveStatus,
                    options: selectedAnswerCards,
                    text: selectedAnswerCards.length > 0
                        ? selectedAnswerCards.map((answer) => answer.option_text).join(', ')
                        : 'No answer selected',
                },
                correct_answer: {
                    title: 'Correct',
                    state: 'correct',
                    options: correctAnswerCards,
                    text: correctAnswerCards.map((answer) => answer.option_text).join(', '),
                },
                rationale: {
                    title: 'Medical Rationale',
                    text: question.explanation_main || 'No rationale available.',
                },
            },
        };
    }

    private async buildSessionPayload(sessionId: string, includeAnswers = false) {
        const session = await this.sessionRepository.findOne({
            where: { id: sessionId },
            relations: [
                'user',
                'exam',
                'category',
                'topic',
                'difficulty',
                'session_questions',
                'session_questions.question',
                'session_questions.question.category',
                'session_questions.question.topic',
                'session_questions.question.difficulty',
            ],
        });

        if (!session) throw new NotFoundException('Practice session not found');

        const orderedQuestions = [...session.session_questions].sort(
            (a, b) => a.order_index - b.order_index,
        );

        const includePracticeRationale = session.mode === PracticeMode.PRACTICE;

        return {
            id: session.id,
            mode: session.mode,
            status: session.status,
            license_type: session.license_type || null,
            started_at: session.started_at,
            submitted_at: session.submitted_at,
            total_questions: session.total_questions,
            answered_questions: session.answered_questions,
            correct_count: session.correct_count,
            incorrect_count: session.incorrect_count,
            score_percentage: session.score_percentage,
            passed: session.passed,
            time_limit_minutes: session.time_limit_minutes,
            time_taken_seconds: session.time_taken_seconds,
            exam: session.exam
                ? {
                    id: session.exam.id,
                    title: session.exam.title,
                    description: session.exam.description,
                    passing_score: session.exam.passing_score,
                    time_limit: session.exam.time_limit,
                }
                : null,
            filters: {
                license_type: session.license_type || null,
                category: session.category
                    ? { id: session.category.id, name: session.category.category_name }
                    : null,
                topic: session.topic
                    ? { id: session.topic.id, name: session.topic.topic_name }
                    : null,
                difficulty: session.difficulty
                    ? { id: session.difficulty.id, name: session.difficulty.level_name }
                    : null,
            },
            questions: orderedQuestions.map((item) =>
                this.sanitizeQuestion(item, includeAnswers, includePracticeRationale),
            ),
        };
    }

    private async recalculateSession(sessionId: string) {
        const session = await this.sessionRepository.findOne({
            where: { id: sessionId },
            relations: ['exam', 'session_questions', 'session_questions.question'],
        });

        if (!session) throw new NotFoundException('Practice session not found');

        const answeredQuestions = session.session_questions.filter(
            (item) => Array.isArray(item.selected_answers) && item.selected_answers.length > 0,
        );
        const correctCount = answeredQuestions.filter((item) => item.is_correct).length;
        const incorrectCount = answeredQuestions.length - correctCount;
        const score = session.total_questions
            ? Number(((correctCount / session.total_questions) * 100).toFixed(2))
            : 0;

        session.answered_questions = answeredQuestions.length;
        session.correct_count = correctCount;
        session.incorrect_count = incorrectCount;
        session.score_percentage = score;

        if (session.status === PracticeSessionStatus.COMPLETED) {
            const passingScore = session.exam?.passing_score || 70;
            session.passed = session.mode === PracticeMode.EXAM ? score >= passingScore : true;
        }

        return this.sessionRepository.save(session);
    }

    private getDateKey(date: Date) {
        return date.toISOString().split('T')[0];
    }

    private formatDurationLabel(seconds?: number | null, includeSeconds = false): string {
        if (!seconds || seconds <= 0) return includeSeconds ? '0m 0s' : '0m';

        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);

        if (includeSeconds) {
            if (hours > 0) return `${hours}h ${minutes}m`;
            return `${minutes}m ${secs}s`;
        }

        if (hours > 0) return `${hours}h ${minutes}m`;
        return `${minutes}m`;
    }

    private getPeriodRange(period: '7d' | '1m' | '3m' | '1y' = '7d') {
        const endDate = new Date();
        endDate.setHours(23, 59, 59, 999);

        const startDate = new Date(endDate);
        const previousStartDate = new Date(endDate);
        const previousEndDate = new Date(endDate);

        if (period === '7d') {
            startDate.setDate(startDate.getDate() - 6);
            previousEndDate.setDate(startDate.getDate() - 1);
            previousEndDate.setHours(23, 59, 59, 999);
            previousStartDate.setTime(previousEndDate.getTime());
            previousStartDate.setDate(previousStartDate.getDate() - 6);
        } else if (period === '1m') {
            startDate.setDate(startDate.getDate() - 29);
            previousEndDate.setDate(startDate.getDate() - 1);
            previousEndDate.setHours(23, 59, 59, 999);
            previousStartDate.setTime(previousEndDate.getTime());
            previousStartDate.setDate(previousStartDate.getDate() - 29);
        } else if (period === '3m') {
            startDate.setMonth(startDate.getMonth() - 3);
            startDate.setDate(startDate.getDate() + 1);
            previousEndDate.setTime(startDate.getTime());
            previousEndDate.setDate(previousEndDate.getDate() - 1);
            previousEndDate.setHours(23, 59, 59, 999);
            previousStartDate.setTime(previousEndDate.getTime());
            previousStartDate.setMonth(previousStartDate.getMonth() - 3);
            previousStartDate.setDate(previousStartDate.getDate() + 1);
        } else {
            startDate.setFullYear(startDate.getFullYear() - 1);
            startDate.setDate(startDate.getDate() + 1);
            previousEndDate.setTime(startDate.getTime());
            previousEndDate.setDate(previousEndDate.getDate() - 1);
            previousEndDate.setHours(23, 59, 59, 999);
            previousStartDate.setTime(previousEndDate.getTime());
            previousStartDate.setFullYear(previousStartDate.getFullYear() - 1);
            previousStartDate.setDate(previousStartDate.getDate() + 1);
        }

        startDate.setHours(0, 0, 0, 0);
        previousStartDate.setHours(0, 0, 0, 0);

        return { startDate, endDate, previousStartDate, previousEndDate };
    }

    private buildChartBuckets(
        period: '7d' | '1m' | '3m' | '1y',
        startDate: Date,
        endDate: Date,
    ) {
        const buckets: Array<{
            key: string;
            label: string;
            start: Date;
            end: Date;
            correct: number;
            total: number;
        }> = [];

        if (period === '7d') {
            for (let offset = 0; offset < 7; offset += 1) {
                const day = new Date(startDate);
                day.setDate(startDate.getDate() + offset);
                const bucketStart = new Date(day);
                bucketStart.setHours(0, 0, 0, 0);
                const bucketEnd = new Date(day);
                bucketEnd.setHours(23, 59, 59, 999);
                buckets.push({
                    key: this.getDateKey(day),
                    label: day.toLocaleDateString('en-US', { weekday: 'short' }),
                    start: bucketStart,
                    end: bucketEnd,
                    correct: 0,
                    total: 0,
                });
            }
            return { granularity: 'day', buckets };
        }

        if (period === '1m') {
            for (let offset = 0; offset < 5; offset += 1) {
                const bucketStart = new Date(startDate);
                bucketStart.setDate(startDate.getDate() + offset * 7);
                const bucketEnd = new Date(bucketStart);
                bucketEnd.setDate(bucketStart.getDate() + 6);
                if (bucketEnd > endDate) bucketEnd.setTime(endDate.getTime());
                buckets.push({
                    key: `${this.getDateKey(bucketStart)}_${this.getDateKey(bucketEnd)}`,
                    label: `W${offset + 1}`,
                    start: bucketStart,
                    end: bucketEnd,
                    correct: 0,
                    total: 0,
                });
            }
            return { granularity: 'week', buckets };
        }

        const monthCount = period === '3m' ? 3 : 12;
        const firstMonth = new Date(endDate.getFullYear(), endDate.getMonth() - (monthCount - 1), 1);
        for (let offset = 0; offset < monthCount; offset += 1) {
            const bucketStart = new Date(firstMonth.getFullYear(), firstMonth.getMonth() + offset, 1);
            const bucketEnd = new Date(firstMonth.getFullYear(), firstMonth.getMonth() + offset + 1, 0, 23, 59, 59, 999);
            buckets.push({
                key: `${bucketStart.getFullYear()}-${String(bucketStart.getMonth() + 1).padStart(2, '0')}`,
                label: bucketStart.toLocaleDateString('en-US', { month: 'short' }),
                start: bucketStart,
                end: bucketEnd,
                correct: 0,
                total: 0,
            });
        }

        return { granularity: 'month', buckets };
    }

    private summarizePerformanceDelta(current: number, previous: number) {
        return Number((current - previous).toFixed(1));
    }

    private buildTopicMastery(items: PracticeSessionQuestion[]) {
        const topicMap = new Map<string, {
            topic_id: string;
            topic_name: string;
            faced_questions: number;
            correct_answers: number;
        }>();

        items.forEach((row) => {
            const topic = row.question.topic;
            if (!topic) return;
            const existing = topicMap.get(topic.id) || {
                topic_id: topic.id,
                topic_name: topic.topic_name,
                faced_questions: 0,
                correct_answers: 0,
            };
            existing.faced_questions += 1;
            existing.correct_answers += row.is_correct ? 1 : 0;
            topicMap.set(topic.id, existing);
        });

        return [...topicMap.values()]
            .map((topic) => {
                const accuracy_rate = topic.faced_questions
                    ? Number(((topic.correct_answers / topic.faced_questions) * 100).toFixed(1))
                    : 0;

                let status: 'strong' | 'moderate' | 'needs_attention' = 'needs_attention';
                let insight = 'Needs attention: review this topic more often.';

                if (accuracy_rate >= 80) {
                    status = 'strong';
                    insight = `Strong: you're ready for more advanced ${topic.topic_name} questions.`;
                } else if (accuracy_rate >= 60) {
                    status = 'moderate';
                    insight = `Moderate: continue reinforcing ${topic.topic_name} concepts.`;
                }

                return {
                    ...topic,
                    accuracy_rate,
                    status,
                    insight,
                };
            })
            .sort((a, b) => b.faced_questions - a.faced_questions || b.accuracy_rate - a.accuracy_rate);
    }

    async getPerformanceDetails(userId: string, query: PerformanceDetailsQueryDto) {
        await this.getUserOrFail(userId);

        const period = query.period || '7d';
        const { startDate, endDate, previousStartDate, previousEndDate } = this.getPeriodRange(period);

        const answeredRows = await this.sessionQuestionRepository.find({
            where: {
                session: { user: { id: userId } },
            },
            relations: ['question', 'question.topic', 'session'],
        });

        const currentAnswers = answeredRows.filter((row) => {
            return row.answered_at && row.answered_at >= startDate && row.answered_at <= endDate;
        });

        const previousAnswers = answeredRows.filter((row) => {
            return row.answered_at && row.answered_at >= previousStartDate && row.answered_at <= previousEndDate;
        });

        const completedSessions = await this.sessionRepository.find({
            where: {
                user: { id: userId },
                status: PracticeSessionStatus.COMPLETED,
            },
        });

        const currentSessions = completedSessions.filter((session) => {
            return session.submitted_at && session.submitted_at >= startDate && session.submitted_at <= endDate;
        });

        const previousSessions = completedSessions.filter((session) => {
            return session.submitted_at && session.submitted_at >= previousStartDate && session.submitted_at <= previousEndDate;
        });

        const currentCorrect = currentAnswers.filter((row) => row.is_correct).length;
        const previousCorrect = previousAnswers.filter((row) => row.is_correct).length;

        const currentAccuracy = currentAnswers.length
            ? Number(((currentCorrect / currentAnswers.length) * 100).toFixed(1))
            : 0;
        const previousAccuracy = previousAnswers.length
            ? Number(((previousCorrect / previousAnswers.length) * 100).toFixed(1))
            : 0;

        const currentStudySeconds = currentSessions.reduce(
            (sum, session) => sum + (session.time_taken_seconds || 0),
            0,
        );
        const previousStudySeconds = previousSessions.reduce(
            (sum, session) => sum + (session.time_taken_seconds || 0),
            0,
        );

        const currentStudyHours = Number((currentStudySeconds / 3600).toFixed(1));
        const previousStudyHours = Number((previousStudySeconds / 3600).toFixed(1));

        const currentTimePerQuestion = currentAnswers.length
            ? Number((currentStudySeconds / currentAnswers.length).toFixed(1))
            : 0;
        const previousTimePerQuestion = previousAnswers.length
            ? Number((previousStudySeconds / previousAnswers.length).toFixed(1))
            : 0;

        const chartConfig = this.buildChartBuckets(period, startDate, endDate);
        currentAnswers.forEach((row) => {
            const answeredAt = row.answered_at as Date;
            const bucket = chartConfig.buckets.find(
                (item) => answeredAt >= item.start && answeredAt <= item.end,
            );
            if (!bucket) return;
            bucket.total += 1;
            bucket.correct += row.is_correct ? 1 : 0;
        });

        const chart = {
            granularity: chartConfig.granularity,
            points: chartConfig.buckets.map((bucket) => ({
                key: bucket.key,
                label: bucket.label,
                faced_questions: bucket.total,
                accuracy: bucket.total
                    ? Number(((bucket.correct / bucket.total) * 100).toFixed(1))
                    : 0,
            })),
        };

        const topic_mastery = this.buildTopicMastery(currentAnswers);

        return {
            period,
            overview: {
                overall_accuracy: currentAccuracy,
                overall_accuracy_change: this.summarizePerformanceDelta(currentAccuracy, previousAccuracy),
                time_per_question_seconds: currentTimePerQuestion,
                time_per_question_improvement: this.summarizePerformanceDelta(previousTimePerQuestion, currentTimePerQuestion),
                study_hours: currentStudyHours,
                study_hours_change: this.summarizePerformanceDelta(currentStudyHours, previousStudyHours),
                faced_questions: currentAnswers.length,
                correct_answers: currentCorrect,
            },
            chart,
            topic_mastery,
        };
    }

    async getTodaysFocus(userId: string) {
        const user = await this.getUserOrFail(userId);
        const { startDate, endDate, previousStartDate, previousEndDate } = this.getPeriodRange('1m');

        const answeredRows = await this.sessionQuestionRepository.find({
            where: {
                session: { user: { id: userId } },
            },
            relations: ['question', 'question.category', 'question.topic', 'session'],
        });

        const allAnsweredRows = answeredRows.filter((row) => row.answered_at);
        const recentAnswers = answeredRows.filter((row) => {
            return row.answered_at && row.answered_at >= startDate && row.answered_at <= endDate;
        });
        const previousAnswers = answeredRows.filter((row) => {
            return row.answered_at && row.answered_at >= previousStartDate && row.answered_at <= previousEndDate;
        });

        const overallCorrect = allAnsweredRows.filter((row) => row.is_correct).length;
        const recentCorrect = recentAnswers.filter((row) => row.is_correct).length;
        const previousCorrect = previousAnswers.filter((row) => row.is_correct).length;

        const examReadiness = allAnsweredRows.length
            ? Number(((overallCorrect / allAnsweredRows.length) * 100).toFixed(1))
            : 0;
        const recentAccuracy = recentAnswers.length
            ? Number(((recentCorrect / recentAnswers.length) * 100).toFixed(1))
            : 0;
        const previousAccuracy = previousAnswers.length
            ? Number(((previousCorrect / previousAnswers.length) * 100).toFixed(1))
            : 0;

        const todayProgress = await this.getDailyProgress(userId);

        const categoryMap = new Map<string, {
            category_id: string;
            category_name: string;
            faced_questions: number;
            correct_answers: number;
            last_active_at?: Date;
        }>();

        recentAnswers.forEach((row) => {
            const category = row.question.category;
            if (!category) return;
            const existing = categoryMap.get(category.id) || {
                category_id: category.id,
                category_name: category.category_name,
                faced_questions: 0,
                correct_answers: 0,
                last_active_at: undefined,
            };
            existing.faced_questions += 1;
            existing.correct_answers += row.is_correct ? 1 : 0;
            if (!existing.last_active_at || (row.answered_at && row.answered_at > existing.last_active_at)) {
                existing.last_active_at = row.answered_at || existing.last_active_at;
            }
            categoryMap.set(category.id, existing);
        });

        const weakCategories = [...categoryMap.values()]
            .map((category) => {
                const accuracy_rate = category.faced_questions
                    ? Number(((category.correct_answers / category.faced_questions) * 100).toFixed(1))
                    : 0;

                let priority = 'Needs Review';
                if (accuracy_rate < 45) {
                    priority = 'High Priority';
                } else if (accuracy_rate < 65) {
                    priority = 'Moderate Priority';
                } else {
                    priority = 'Low Priority';
                }

                const lastActiveDays = category.last_active_at
                    ? Math.max(
                        0,
                        Math.floor(
                            (Date.now() - category.last_active_at.getTime()) / (1000 * 60 * 60 * 24),
                        ),
                    )
                    : null;

                return {
                    ...category,
                    accuracy_rate,
                    priority,
                    status_text:
                        accuracy_rate < 50
                            ? 'Needs Review'
                            : accuracy_rate < 70
                                ? `Last active ${lastActiveDays ?? 0}d ago`
                                : 'Improving',
                    last_active_days: lastActiveDays,
                };
            })
            .sort((a, b) => a.accuracy_rate - b.accuracy_rate || b.faced_questions - a.faced_questions)
            .slice(0, 3);

        const topicMap = new Map<string, {
            topic_id: string;
            topic_name: string;
            category_id?: string;
            category_name?: string;
            faced_questions: number;
            correct_answers: number;
        }>();

        recentAnswers.forEach((row) => {
            const topic = row.question.topic;
            if (!topic) return;
            const existing = topicMap.get(topic.id) || {
                topic_id: topic.id,
                topic_name: topic.topic_name,
                category_id: row.question.category?.id,
                category_name: row.question.category?.category_name,
                faced_questions: 0,
                correct_answers: 0,
            };
            existing.faced_questions += 1;
            existing.correct_answers += row.is_correct ? 1 : 0;
            topicMap.set(topic.id, existing);
        });

        const weakestTopic = [...topicMap.values()]
            .map((topic) => ({
                ...topic,
                accuracy_rate: topic.faced_questions
                    ? Number(((topic.correct_answers / topic.faced_questions) * 100).toFixed(1))
                    : 0,
            }))
            .sort((a, b) => a.accuracy_rate - b.accuracy_rate || b.faced_questions - a.faced_questions)[0];

        let recommendation: {
            title: string;
            description: string;
            question_count: number;
            action: {
                mode: string;
                category_id: string | null;
                topic_id: string | null;
                question_count: number;
                randomize: boolean;
            };
        } | null = null;
        if (weakestTopic || weakCategories[0]) {
            const titleSource = weakestTopic?.topic_name || weakCategories[0]?.category_name || 'Focused Practice';
            recommendation = {
                title: `Targeted: ${titleSource}`,
                description: 'Based on your recent performance, we recommend focusing on this area next.',
                question_count: 20,
                action: {
                    mode: 'practice',
                    category_id: weakestTopic?.category_id || weakCategories[0]?.category_id || null,
                    topic_id: weakestTopic?.topic_id || null,
                    question_count: 20,
                    randomize: true,
                },
            };
        }

        if (!recommendation) {
            const license = await this.getLicense(user);
            const fallbackQuestion = await this.questionRepository.findOne({
                where: license ? { license: { id: license.id }, status: true } : { status: true },
                relations: ['category', 'topic'],
            });

            recommendation = {
                title: 'Targeted: Starter Quiz',
                description: 'Start with a short focused quiz to generate better recommendations.',
                question_count: 20,
                action: {
                    mode: 'practice',
                    category_id: fallbackQuestion?.category?.id || null,
                    topic_id: fallbackQuestion?.topic?.id || null,
                    question_count: 20,
                    randomize: true,
                },
            };
        }

        return {
            exam_readiness: {
                percentage: examReadiness,
                change_percentage: this.summarizePerformanceDelta(recentAccuracy, previousAccuracy),
                based_on_questions: allAnsweredRows.length,
            },
            daily_question_goal: {
                answered_questions: todayProgress.daily_progress.answered_questions,
                target_questions: todayProgress.daily_progress.target_questions,
                completion_percentage: todayProgress.daily_progress.completion_percentage,
                remaining_questions: todayProgress.daily_progress.remaining_questions,
                message: todayProgress.daily_progress.message,
            },
            weak_categories: weakCategories,
            smart_recommendation: recommendation,
        };
    }

    async getTopicMastery(userId: string, query: TopicMasteryQueryDto) {
        await this.getUserOrFail(userId);

        const period = query.period || '7d';
        const page = query.page || 1;
        const limit = query.limit || 10;
        const { startDate, endDate } = this.getPeriodRange(period);

        const answeredRows = await this.sessionQuestionRepository.find({
            where: {
                session: { user: { id: userId } },
            },
            relations: ['question', 'question.topic'],
        });

        const filteredAnswers = answeredRows.filter((row) => {
            const matchesPeriod = Boolean(
                row.answered_at && row.answered_at >= startDate && row.answered_at <= endDate,
            );
            const matchesSearch = query.search
                ? Boolean(
                    row.question.topic?.topic_name
                        ?.toLowerCase()
                        .includes(query.search.toLowerCase()),
                )
                : true;
            return matchesPeriod && matchesSearch;
        });

        const topicMastery = this.buildTopicMastery(filteredAnswers);
        const total = topicMastery.length;
        const startIndex = (page - 1) * limit;

        return {
            data: topicMastery.slice(startIndex, startIndex + limit),
            meta: {
                total,
                page,
                limit,
                last_page: Math.ceil(total / limit),
                has_next_page: page < Math.ceil(total / limit),
                has_prev_page: page > 1,
            },
        };
    }

    private async getAnsweredCountsByDay(userId: string, startDate: Date) {
        const rows = await this.sessionQuestionRepository
            .createQueryBuilder('sessionQuestion')
            .leftJoin('sessionQuestion.session', 'session')
            .select('DATE(sessionQuestion.answered_at)', 'day')
            .addSelect('COUNT(sessionQuestion.id)', 'answered')
            .where('session.user_id = :userId', { userId })
            .andWhere('sessionQuestion.answered_at IS NOT NULL')
            .andWhere('sessionQuestion.answered_at >= :startDate', { startDate })
            .groupBy('DATE(sessionQuestion.answered_at)')
            .orderBy('DATE(sessionQuestion.answered_at)', 'ASC')
            .getRawMany();

        return new Map<string, number>(
            rows.map((row) => [String(row.day), Number(row.answered)]),
        );
    }

    private async buildActiveSessionSummary(userId: string) {
        const activeSession = await this.sessionRepository.findOne({
            where: {
                user: { id: userId },
                status: PracticeSessionStatus.IN_PROGRESS,
            },
            relations: [
                'exam',
                'category',
                'topic',
                'difficulty',
                'session_questions',
            ],
            order: { updated_at: 'DESC' },
        });

        if (!activeSession) return null;

        const nextQuestion = [...activeSession.session_questions]
            .sort((a, b) => a.order_index - b.order_index)
            .find((item) => !item.selected_answers?.length);

        return {
            session_id: activeSession.id,
            mode: activeSession.mode,
            status: activeSession.status,
            answered_questions: activeSession.answered_questions,
            total_questions: activeSession.total_questions,
            completion_percentage: activeSession.total_questions
                ? Number(
                    ((activeSession.answered_questions / activeSession.total_questions) * 100).toFixed(1),
                )
                : 0,
            next_session_question_id: nextQuestion?.id || null,
            next_question_number: nextQuestion?.order_index || null,
            exam: activeSession.exam
                ? {
                    id: activeSession.exam.id,
                    title: activeSession.exam.title,
                }
                : null,
            filters: {
                category: activeSession.category
                    ? {
                        id: activeSession.category.id,
                        name: activeSession.category.category_name,
                    }
                    : null,
                topic: activeSession.topic
                    ? {
                        id: activeSession.topic.id,
                        name: activeSession.topic.topic_name,
                    }
                    : null,
                difficulty: activeSession.difficulty
                    ? {
                        id: activeSession.difficulty.id,
                        name: activeSession.difficulty.level_name,
                    }
                    : null,
            },
            started_at: activeSession.started_at,
            updated_at: activeSession.updated_at,
        };
    }

    async getDailyProgress(userId: string) {
        const user = await this.getUserOrFail(userId);
        const targetQuestions = user.practice_daily_goal || 50;

        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);

        const twentyOneDaysAgo = new Date(todayStart);
        twentyOneDaysAgo.setDate(twentyOneDaysAgo.getDate() - 20);

        const fifteenDaysAgo = new Date(todayStart);
        fifteenDaysAgo.setDate(fifteenDaysAgo.getDate() - 14);

        const dailyCounts = await this.getAnsweredCountsByDay(userId, twentyOneDaysAgo);
        const todayKey = this.getDateKey(todayStart);
        const todayAnswered = dailyCounts.get(todayKey) || 0;

        let streak = 0;
        const cursor = new Date(todayStart);
        while (true) {
            const key = this.getDateKey(cursor);
            const count = dailyCounts.get(key) || 0;
            if (count <= 0) break;
            streak += 1;
            cursor.setDate(cursor.getDate() - 1);
        }

        const currentWeekDays = Array.from({ length: 7 }, (_, index) => {
            const day = new Date(todayStart);
            day.setDate(todayStart.getDate() - (6 - index));
            return day;
        });

        const previousWeekDays = Array.from({ length: 7 }, (_, index) => {
            const day = new Date(todayStart);
            day.setDate(todayStart.getDate() - (13 - index));
            return day;
        });

        const weeklySeries = currentWeekDays.map((day) => {
            const key = this.getDateKey(day);
            return {
                date: key,
                label: day.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(),
                answered_questions: dailyCounts.get(key) || 0,
            };
        });

        const currentWeekTotal = weeklySeries.reduce(
            (sum, item) => sum + item.answered_questions,
            0,
        );
        const previousWeekTotal = previousWeekDays.reduce((sum, day) => {
            return sum + (dailyCounts.get(this.getDateKey(day)) || 0);
        }, 0);

        const weeklyChangePercentage = previousWeekTotal
            ? Number(
                (((currentWeekTotal - previousWeekTotal) / previousWeekTotal) * 100).toFixed(1),
            )
            : currentWeekTotal > 0
                ? 100
                : 0;

        const activeSession = await this.buildActiveSessionSummary(userId);

        return {
            daily_progress: {
                answered_questions: todayAnswered,
                target_questions: targetQuestions,
                remaining_questions: Math.max(targetQuestions - todayAnswered, 0),
                completion_percentage: Math.min(
                    100,
                    Number(((todayAnswered / targetQuestions) * 100).toFixed(1)),
                ),
                message:
                    todayAnswered >= targetQuestions
                        ? 'Daily goal achieved.'
                        : `You are ${Math.min(100, Math.round((todayAnswered / targetQuestions) * 100))}% of the way to your daily goal.`,
            },
            active_session: activeSession,
            streak: {
                current_days: streak,
                message:
                    streak > 0
                        ? `+1 Day today • Keep it up, ${user.fullName || 'Nurse'}!`
                        : 'Answer questions today to start your streak.',
            },
            weekly_performance: {
                total_answered: currentWeekTotal,
                change_percentage: weeklyChangePercentage,
                series: weeklySeries,
            },
            daily_goal: {
                current_target: targetQuestions,
                allowed_options: [10, 25, 50, 100, 150, 200],
            },
        };
    }

    async updateDailyGoal(userId: string, dto: UpdateDailyGoalDto) {
        const user = await this.getUserOrFail(userId);
        user.practice_daily_goal = dto.target_questions;
        await this.userRepository.save(user);

        return {
            message: 'Daily goal updated successfully',
            data: {
                target_questions: user.practice_daily_goal,
            },
        };
    }

    async checkResumeSession(userId: string) {
        const activeSession = await this.buildActiveSessionSummary(userId);
        return {
            has_resume_session: Boolean(activeSession),
            resume_session: activeSession,
        };
    }

    async getResumeSessionData(userId: string, sessionId: string) {
        const session = await this.sessionRepository.findOne({
            where: {
                id: sessionId,
                user: { id: userId },
                status: PracticeSessionStatus.IN_PROGRESS,
            },
        });

        if (!session) {
            throw new NotFoundException('Resume session not found');
        }

        return this.buildSessionPayload(sessionId, false);
    }

    async getDashboard(userId: string) {
        const user = await this.getUserOrFail(userId);
        const userLicenseType = this.getUserLicenseType(user);

        const completedSessions = await this.sessionRepository.find({
            where: {
                user: { id: userId },
                status: PracticeSessionStatus.COMPLETED,
            },
            relations: ['category'],
            order: { submitted_at: 'DESC' },
        });

        const totalQuestions = completedSessions.reduce(
            (sum, item) => sum + item.total_questions,
            0,
        );
        const totalCorrect = completedSessions.reduce(
            (sum, item) => sum + item.correct_count,
            0,
        );
        const accuracy = totalQuestions
            ? Number(((totalCorrect / totalQuestions) * 100).toFixed(1))
            : 0;

        const examCount = completedSessions.filter(
            (item) => item.mode === PracticeMode.EXAM,
        ).length;

        const weakestCategoryMap = new Map<string, { name: string; total: number; correct: number }>();
        completedSessions.forEach((item) => {
            if (!item.category) return;
            const existing = weakestCategoryMap.get(item.category.id) || {
                name: item.category.category_name,
                total: 0,
                correct: 0,
            };
            existing.total += item.total_questions;
            existing.correct += item.correct_count;
            weakestCategoryMap.set(item.category.id, existing);
        });

        const weakestCategory = [...weakestCategoryMap.values()].sort((a, b) => {
            const aRate = a.total ? a.correct / a.total : 0;
            const bRate = b.total ? b.correct / b.total : 0;
            return aRate - bRate;
        })[0];

        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);

        const todayAnswered = await this.sessionQuestionRepository
            .createQueryBuilder('sessionQuestion')
            .leftJoin('sessionQuestion.session', 'session')
            .where('session.user_id = :userId', { userId })
            .andWhere('sessionQuestion.answered_at IS NOT NULL')
            .andWhere('sessionQuestion.answered_at >= :todayStart', { todayStart })
            .getCount();

        return {
            welcome: {
                full_name: user.fullName,
                license_type: userLicenseType || null,
            },
            performance_summary: {
                accuracy,
                exams_total: examCount,
                focus_needed: weakestCategory
                    ? {
                        title: weakestCategory.name,
                        average_score: weakestCategory.total
                            ? Number(
                                ((weakestCategory.correct / weakestCategory.total) * 100).toFixed(1),
                            )
                            : 0,
                    }
                    : null,
            },
            daily_progress: {
                answered_questions: todayAnswered,
                target_questions: user.practice_daily_goal || 50,
                completion_percentage: Math.min(
                    100,
                    Number(((todayAnswered / (user.practice_daily_goal || 50)) * 100).toFixed(1)),
                ),
            },
        };
    }

    async getSetupData(userId: string) {
        const user = await this.getUserOrFail(userId);
        const userLicenseType = this.getUserLicenseType(user);

        const questionBaseQuery = this.questionRepository
            .createQueryBuilder('question')
            .leftJoin('question.license', 'license')
            .leftJoin('question.category', 'category')
            .leftJoin('question.topic', 'topic')
            .leftJoin('question.difficulty', 'difficulty')
            .where('question.status = :status', { status: true });

        if (userLicenseType) {
            questionBaseQuery.andWhere('license.license_name = :licenseType', {
                licenseType: userLicenseType,
            });
        }

        const [difficulties, categories] = await Promise.all([
            this.difficultyRepository.find({ order: { level_name: 'ASC' } }),
            questionBaseQuery
                .clone()
                .select('category.id', 'id')
                .addSelect('category.category_name', 'name')
                .addSelect('COUNT(question.id)', 'total_questions')
                .groupBy('category.id')
                .addGroupBy('category.category_name')
                .orderBy('category.category_name', 'ASC')
                .getRawMany(),
        ]);

        const answeredByCategory = await this.sessionQuestionRepository
            .createQueryBuilder('sessionQuestion')
            .leftJoin('sessionQuestion.session', 'session')
            .leftJoin('sessionQuestion.question', 'question')
            .leftJoin('question.category', 'category')
            .select('category.id', 'category_id')
            .addSelect('COUNT(DISTINCT question.id)', 'answered')
            .where('session.user_id = :userId', { userId })
            .andWhere('sessionQuestion.answered_at IS NOT NULL')
            .groupBy('category.id')
            .getRawMany();

        const answeredMap = new Map<string, number>(
            answeredByCategory.map((row) => [row.category_id, Number(row.answered)]),
        );

        return {
            difficulty_levels: difficulties.map((difficulty) => ({
                id: difficulty.id,
                name: difficulty.level_name,
            })),
            categories: categories.map((category) => {
                const answered = answeredMap.get(category.id) || 0;
                const total = Number(category.total_questions || 0);
                return {
                    id: category.id,
                    name: category.name,
                    total_questions: total,
                    answered_questions: answered,
                    mastery_percentage: total
                        ? Number(((answered / total) * 100).toFixed(1))
                        : 0,
                };
            }),
        };
    }

    async getTopics(userId: string, categoryId?: string) {
        const user = await this.getUserOrFail(userId);
        const userLicenseType = this.getUserLicenseType(user);

        const qb = this.questionRepository
            .createQueryBuilder('question')
            .leftJoin('question.license', 'license')
            .leftJoin('question.topic', 'topic')
            .leftJoin('question.category', 'category')
            .where('question.status = :status', { status: true });

        if (userLicenseType) {
            qb.andWhere('license.license_name = :licenseType', {
                licenseType: userLicenseType,
            });
        }

        if (categoryId) {
            qb.andWhere('category.id = :categoryId', { categoryId });
        }

        const topics = await qb
            .select('topic.id', 'id')
            .addSelect('topic.topic_name', 'name')
            .addSelect('COUNT(question.id)', 'total_questions')
            .groupBy('topic.id')
            .addGroupBy('topic.topic_name')
            .orderBy('topic.topic_name', 'ASC')
            .getRawMany();

        return {
            topics: topics.map((topic) => ({
                id: topic.id,
                name: topic.name,
                total_questions: Number(topic.total_questions || 0),
            })),
        };
    }

    async getAvailableExams(userId: string, query: PracticeExamQueryDto) {
        const user = await this.getUserOrFail(userId);
        const userLicenseType = this.getUserLicenseType(user);
        const page = query.page || 1;
        const limit = query.limit || 10;
        const skip = (page - 1) * limit;

        const qb = this.examRepository
            .createQueryBuilder('exam')
            .leftJoinAndSelect('exam.category', 'category')
            .leftJoinAndSelect('exam.topic', 'topic')
            .leftJoinAndSelect('exam.questions', 'questions')
            .leftJoinAndSelect('questions.difficulty', 'difficulty')
            .distinct(true);

        if (userLicenseType) {
            qb.andWhere('exam.license_type = :licenseType', {
                licenseType: userLicenseType,
            });
        }

        if (query.category_id) {
            qb.andWhere('category.id = :categoryId', { categoryId: query.category_id });
        }

        if (query.topic_id) {
            qb.andWhere('topic.id = :topicId', { topicId: query.topic_id });
        }

        if (query.difficulty_id) {
            qb.andWhere('difficulty.id = :difficultyId', {
                difficultyId: query.difficulty_id,
            });
        }

        const [data, total] = await qb
            .orderBy('exam.created_at', 'DESC')
            .skip(skip)
            .take(limit)
            .getManyAndCount();

        return {
            data: data.map((exam) => ({
                id: exam.id,
                title: exam.title,
                description: exam.description,
                total_questions: exam.total_questions,
                time_limit: exam.time_limit,
                passing_score: exam.passing_score,
                category: exam.category
                    ? { id: exam.category.id, name: exam.category.category_name }
                    : null,
                topic: exam.topic
                    ? { id: exam.topic.id, name: exam.topic.topic_name }
                    : null,
            })),
            meta: {
                total,
                page,
                last_page: Math.ceil(total / limit),
                has_next_page: page < Math.ceil(total / limit),
                has_prev_page: page > 1,
            },
        };
    }

    async startSession(userId: string, dto: StartPracticeSessionDto) {
        const user = await this.getUserOrFail(userId);
        const relations = await this.getFilterRelations(dto);
        const userLicenseType = this.getUserLicenseType(user);

        if (!userLicenseType) {
            throw new BadRequestException('User license type is required');
        }

        if (dto.license_type !== userLicenseType) {
            throw new BadRequestException('license_type must match the authenticated user license type');
        }

        const sessionLicenseType = dto.license_type;

        let exam: Exam | null = null;
        let selectedQuestions: Question[] = [];

        if (dto.exam_id) {
            exam = await this.examRepository.findOne({
                where: { id: dto.exam_id },
                relations: [
                    'category',
                    'topic',
                    'questions',
                    'questions.category',
                    'questions.topic',
                    'questions.difficulty',
                    'questions.license',
                ],
            });
        }

        if (dto.mode === PracticeMode.EXAM && !exam) {
            throw new BadRequestException('Exam selection is required for exam mode');
        }

        if (dto.exam_id && !exam) {
            throw new NotFoundException('Exam not found');
        }

        if (exam) {
            selectedQuestions = exam.questions.filter((question) => {
                if (!question.status) return false;
                if (sessionLicenseType && question.license?.license_name !== sessionLicenseType) return false;
                if (relations.category && question.category?.id !== relations.category.id) return false;
                if (relations.topic && question.topic?.id !== relations.topic.id) return false;
                if (relations.difficulty && question.difficulty?.id !== relations.difficulty.id) return false;
                return true;
            });
        } else {
            const questionCount = dto.question_count || 25;
            const qb = this.questionRepository
                .createQueryBuilder('question')
                .leftJoinAndSelect('question.license', 'license')
                .leftJoinAndSelect('question.category', 'category')
                .leftJoinAndSelect('question.topic', 'topic')
                .leftJoinAndSelect('question.difficulty', 'difficulty')
                .where('question.status = :status', { status: true });

            if (sessionLicenseType) {
                qb.andWhere('license.license_name = :licenseType', { licenseType: sessionLicenseType });
            }

            if (relations.category) {
                qb.andWhere('category.id = :categoryId', {
                    categoryId: relations.category.id,
                });
            }

            if (relations.topic) {
                qb.andWhere('topic.id = :topicId', { topicId: relations.topic.id });
            }

            if (relations.difficulty) {
                qb.andWhere('difficulty.id = :difficultyId', {
                    difficultyId: relations.difficulty.id,
                });
            }

            selectedQuestions = await qb
                .orderBy('RANDOM()')
                .limit(questionCount)
                .getMany();
        }

        const requestedCount = exam
            ? exam.total_questions
            : dto.question_count || 25;

        if (!selectedQuestions.length) {
            throw new BadRequestException('No questions found for the selected filters');
        }

        if (dto.randomize !== false) {
            selectedQuestions = [...selectedQuestions].sort(() => Math.random() - 0.5);
        }

        selectedQuestions = selectedQuestions.slice(0, requestedCount);

        if (!selectedQuestions.length) {
            throw new BadRequestException('Unable to start session with the selected exam');
        }

        const sessionEntity = this.sessionRepository.create({
            user,
            mode: dto.mode,
            status: PracticeSessionStatus.IN_PROGRESS,
            license_type: sessionLicenseType,
            category: relations.category,
            topic: relations.topic,
            difficulty: relations.difficulty,
            exam: exam || undefined,
            total_questions: selectedQuestions.length,
            answered_questions: 0,
            correct_count: 0,
            incorrect_count: 0,
            score_percentage: 0,
            randomize: dto.randomize !== false,
            time_limit_minutes: exam?.time_limit,
            started_at: new Date(),
        });

        const session = await this.sessionRepository.save(sessionEntity);

        const sessionQuestions = selectedQuestions.map((question, index) =>
            this.sessionQuestionRepository.create({
                session,
                question,
                order_index: index + 1,
            }),
        );

        await this.sessionQuestionRepository.save(sessionQuestions);

        return this.buildSessionPayload(session.id, false);
    }

    async getSession(userId: string, sessionId: string) {
        const session = await this.sessionRepository.findOne({
            where: { id: sessionId, user: { id: userId } },
        });

        if (!session) throw new NotFoundException('Practice session not found');
        return this.buildSessionPayload(sessionId, false);
    }

    async saveAnswer(
        userId: string,
        sessionId: string,
        sessionQuestionId: string,
        dto: SavePracticeAnswerDto,
    ) {
        const sessionQuestion = await this.sessionQuestionRepository.findOne({
            where: {
                id: sessionQuestionId,
                session: { id: sessionId, user: { id: userId } },
            },
            relations: ['session', 'question'],
        });

        if (!sessionQuestion) throw new NotFoundException('Session question not found');
        if (sessionQuestion.session.status !== PracticeSessionStatus.IN_PROGRESS) {
            throw new BadRequestException('Cannot answer a completed session');
        }

        const selectedAnswers = this.normalizeAnswers(dto.selected_answers);

        sessionQuestion.selected_answers = selectedAnswers;
        sessionQuestion.is_correct = this.areAnswersEqual(
            selectedAnswers,
            sessionQuestion.question.correct_answers,
        );
        sessionQuestion.answered_at = new Date();

        await this.sessionQuestionRepository.save(sessionQuestion);
        await this.recalculateSession(sessionId);

        return {
            message: 'Answer saved successfully',
            data: {
                session_question_id: sessionQuestion.id,
                selected_answers: sessionQuestion.selected_answers,
                is_correct: sessionQuestion.is_correct,
            },
        };
    }

    async submitSession(userId: string, sessionId: string) {
        const session = await this.sessionRepository.findOne({
            where: { id: sessionId, user: { id: userId } },
            relations: ['exam'],
        });

        if (!session) throw new NotFoundException('Practice session not found');
        if (session.status !== PracticeSessionStatus.IN_PROGRESS) {
            throw new BadRequestException('Session already submitted');
        }

        const startedAt = session.started_at || session.created_at;
        const now = new Date();

        session.status = PracticeSessionStatus.COMPLETED;
        session.submitted_at = now;
        session.time_taken_seconds = Math.max(
            0,
            Math.floor((now.getTime() - startedAt.getTime()) / 1000),
        );

        await this.sessionRepository.save(session);
        await this.recalculateSession(sessionId);

        if (session.mode === PracticeMode.EXAM && session.exam) {
            const existingResult = await this.examResultRepository.findOne({
                where: {
                    userId,
                    examId: session.exam.id,
                },
            });

            const resultRecord = existingResult ?? this.examResultRepository.create();
            resultRecord.userId = userId;
            resultRecord.examId = session.exam.id;
            resultRecord.score = Math.round(session.score_percentage || 0);
            resultRecord.result = session.passed === true ? 'Pass' : 'Fail';
            resultRecord.time_spent_minutes = session.time_taken_seconds
                ? Math.max(1, Math.ceil(session.time_taken_seconds / 60))
                : 0;
            resultRecord.total_questions = session.total_questions || 0;
            resultRecord.correct_answers = session.correct_count || 0;

            await this.examResultRepository.save(resultRecord);

            const user = await this.userRepository.findOneBy({ id: userId });
            if (user) {
                const passed = session.passed === true;
                this.notificationService.sendToUser({
                    userId: user.id,
                    fcmToken: user.fcm_token,
                    title: passed ? 'Exam Passed!' : 'Exam Result',
                    body: passed
                        ? `You scored ${session.score_percentage}% on ${session.exam.title}. Great job!`
                        : `You scored ${session.score_percentage}% on ${session.exam.title}. Keep practicing!`,
                    type: 'exam_result',
                    data: {
                        sessionId: session.id,
                        examId: session.exam.id,
                        score: String(session.score_percentage),
                        result: passed ? 'pass' : 'fail',
                    },
                });
            }
        }

        const report = await this.getSessionReport(userId, sessionId);

        const sanitizedQuestions = Array.isArray(report.questions)
            ? report.questions.map((question) => {
                const sanitizedQuestion = { ...question };
                delete sanitizedQuestion.explanation_main;
                delete sanitizedQuestion.rationales;
                return sanitizedQuestion;
            })
            : report.questions;

        return {
            ...report,
            questions: sanitizedQuestions,
        };
    }

    async getSessionReport(userId: string, sessionId: string) {
        const session = await this.sessionRepository.findOne({
            where: { id: sessionId, user: { id: userId } },
        });

        if (!session) throw new NotFoundException('Practice session not found');
        return this.buildSessionReport(sessionId);
    }

    async getUiComprehensiveReport(userId: string, sessionId: string) {
        const report = await this.getSessionReport(userId, sessionId);

        const score = report.summary?.score_percentage || 0;
        const nclexStatus = report.summary?.nclex_status || null;
        const nclexMessage = nclexStatus === 'PASS'
            ? 'Your performance meets the current proficiency benchmark for the licensure examination.'
            : nclexStatus === 'FAIL'
                ? 'Your performance is below the NCLEX proficiency benchmark. We recommend focused practice.'
                : null;

        const timeSpentLabel = this.formatDurationLabel(
            report.summary?.time_taken_seconds || 0,
            true,
        );

        const firstQuestionWithFocus = (report.questions || []).find(
            (question: any) => question?.category?.name || question?.topic?.name,
        );
        const firstReviewWithFocus = (report.performance_breakdown?.review_items || []).find(
            (item: any) => item?.category_label || item?.topic_label,
        );

        const focusCategory =
            report.filters?.category?.name ||
            report.filters?.topic?.name ||
            firstQuestionWithFocus?.category?.name ||
            firstQuestionWithFocus?.topic?.name ||
            firstReviewWithFocus?.category_label ||
            firstReviewWithFocus?.topic_label ||
            null;

        const breakdown = report.performance_breakdown;
        const allCount = breakdown?.tabs?.all?.count || 0;
        const correctCount = breakdown?.tabs?.correct?.count || 0;
        const incorrectCount = breakdown?.tabs?.incorrect?.count || 0;

        const questionDetailsMap = new Map(
            (report.questions || []).map((question: any) => [
                question.session_question_id,
                {
                    rationales: question.rationales || {
                        option_a: null,
                        option_b: null,
                        option_c: null,
                        option_d: null,
                    },
                },
            ]),
        );

        const detailedAnalysis = (breakdown?.review_items || []).map((item, index) => ({
            ...(questionDetailsMap.get(item.session_question_id) || {
                rationales: {
                    option_a: null,
                    option_b: null,
                    option_c: null,
                    option_d: null,
                },
            }),
            index: index + 1,
            session_question_id: item.session_question_id,
            question_id: item.question_id,
            status: item.review_status,
            is_correct: item.is_correct,
            category_label: item.category_label,
            topic_label: item.topic_label,
            question_text: item.question_prompt,
        }));

        return {
            session_id: report.id,
            score_percentage: score,
            nclex_status: nclexStatus,
            nclex_message: nclexMessage,
            time_spent_label: timeSpentLabel,
            questions_count: report.summary?.total_questions || 0,
            focus_category: focusCategory,
            tabs: {
                all: allCount,
                correct: correctCount,
                incorrect: incorrectCount,
            },
            detailed_analysis: detailedAnalysis,
        };
    }

    private async buildSessionReport(sessionId: string) {
        const payload = await this.buildSessionPayload(sessionId, true);
        const session = await this.sessionRepository.findOne({
            where: { id: sessionId },
            relations: [
                'exam',
                'session_questions',
                'session_questions.question',
                'session_questions.question.category',
                'session_questions.question.topic',
                'session_questions.question.difficulty',
            ],
        });

        if (!session) throw new NotFoundException('Practice session not found');

        const byCategory = new Map<string, { name: string; total: number; correct: number }>();

        session.session_questions.forEach((item) => {
            const category = item.question.category;
            if (!category) return;
            const existing = byCategory.get(category.id) || {
                name: category.category_name,
                total: 0,
                correct: 0,
            };
            existing.total += 1;
            existing.correct += item.is_correct ? 1 : 0;
            byCategory.set(category.id, existing);
        });

        const reviewItems = [...session.session_questions]
            .sort((a, b) => a.order_index - b.order_index)
            .map((item) => this.buildPerformanceBreakdownItem(item));

        const correctItems = reviewItems.filter((item) => item.review_status === 'correct');
        const incorrectItems = reviewItems.filter((item) => item.review_status === 'incorrect');

        return {
            ...payload,
            summary: {
                total_questions: session.total_questions,
                answered_questions: session.answered_questions,
                correct_count: session.correct_count,
                incorrect_count: session.incorrect_count,
                score_percentage: session.score_percentage,
                passed: session.passed,
                nclex_status:
                    session.mode === PracticeMode.EXAM
                        ? session.passed
                            ? 'PASS'
                            : 'FAIL'
                        : null,
                time_taken_seconds: session.time_taken_seconds,
                time_limit_minutes: session.time_limit_minutes,
            },
            performance_breakdown: {
                title: 'Performance Breakdown',
                subtitle: 'Review your answers and rationales',
                tabs: {
                    default: 'all',
                    all: {
                        label: `All (${reviewItems.length})`,
                        value: 'all',
                        count: reviewItems.length,
                    },
                    correct: {
                        label: `Correct (${correctItems.length})`,
                        value: 'correct',
                        count: correctItems.length,
                    },
                    incorrect: {
                        label: `Incorrect (${incorrectItems.length})`,
                        value: 'incorrect',
                        count: incorrectItems.length,
                    },
                },
                review_items: reviewItems,
                grouped_items: {
                    all: reviewItems,
                    correct: correctItems,
                    incorrect: incorrectItems,
                },
                category_summary: [...byCategory.entries()].map(([id, value]) => ({
                    category_id: id,
                    category_name: value.name,
                    total_questions: value.total,
                    correct_answers: value.correct,
                    accuracy: value.total
                        ? Number(((value.correct / value.total) * 100).toFixed(1))
                        : 0,
                })),
            },
        };
    }

    async getQuestionReview(userId: string, sessionId: string, sessionQuestionId: string) {
        const sessionQuestion = await this.sessionQuestionRepository.findOne({
            where: {
                id: sessionQuestionId,
                session: { id: sessionId, user: { id: userId } },
            },
            relations: [
                'question',
                'question.category',
                'question.topic',
                'question.difficulty',
            ],
        });

        if (!sessionQuestion) throw new NotFoundException('Session question not found');

        return this.sanitizeQuestion(sessionQuestion, true);
    }

    async getExamModeSummary(userId: string) {
        const completedExamSessions = await this.sessionRepository.find({
            where: {
                user: { id: userId },
                status: PracticeSessionStatus.COMPLETED,
                mode: PracticeMode.EXAM,
            },
            select: {
                score_percentage: true,
            },
            order: { submitted_at: 'DESC' },
        });

        const total_exams = completedExamSessions.length;
        const average_score = total_exams
            ? Number(
                (
                    completedExamSessions.reduce(
                        (sum, session) => sum + (session.score_percentage || 0),
                        0,
                    ) / total_exams
                ).toFixed(1),
            )
            : 0;

        return {
            average_score,
            total_exams,
        };
    }

    async getHistory(userId: string, query: PracticeHistoryQueryDto) {
        const page = query.page || 1;
        const limit = query.limit || 10;
        const skip = (page - 1) * limit;

        const qb = this.sessionRepository
            .createQueryBuilder('session')
            .leftJoinAndSelect('session.category', 'category')
            .leftJoinAndSelect('session.topic', 'topic')
            .leftJoinAndSelect('session.exam', 'exam')
            .where('session.user_id = :userId', { userId })
            .andWhere('session.status = :status', { status: PracticeSessionStatus.COMPLETED });

        if (query.mode) {
            qb.andWhere('session.mode = :mode', { mode: query.mode });
        }

        const [data, total] = await qb
            .orderBy('session.submitted_at', 'DESC')
            .skip(skip)
            .take(limit)
            .getManyAndCount();

        return {
            data: data.map((item) => ({
                id: item.id,
                mode: item.mode,
                score_percentage: item.score_percentage,
                correct_count: item.correct_count,
                incorrect_count: item.incorrect_count,
                total_questions: item.total_questions,
                submitted_at: item.submitted_at,
                category: item.category?.category_name || null,
                topic: item.topic?.topic_name || null,
                exam_title: item.exam?.title || null,
            })),
            meta: {
                total,
                page,
                last_page: Math.ceil(total / limit),
                has_next_page: page < Math.ceil(total / limit),
                has_prev_page: page > 1,
            },
        };
    }

    async getUiExamHistory(userId: string, query: UiPracticeHistoryQueryDto) {
        const page = query.page || 1;
        const limit = query.limit || 10;
        const skip = (page - 1) * limit;

        const qb = this.sessionRepository
            .createQueryBuilder('session')
            .leftJoinAndSelect('session.category', 'category')
            .leftJoinAndSelect('session.topic', 'topic')
            .leftJoinAndSelect('session.exam', 'exam')
            .where('session.user_id = :userId', { userId })
            .andWhere('session.status = :status', { status: PracticeSessionStatus.COMPLETED });

        if (query.mode) {
            qb.andWhere('session.mode = :mode', { mode: query.mode });
        }

        if (query.search) {
            qb.andWhere('exam.title LIKE :search', { search: `%${query.search}%` });
        }

        const summaryRows = await qb.clone().orderBy('session.submitted_at', 'DESC').getMany();
        const totalExams = summaryRows.length;
        const avgScore = totalExams
            ? Number((summaryRows.reduce((sum, s) => sum + s.score_percentage, 0) / totalExams).toFixed(1))
            : 0;
        const recent5 = summaryRows.slice(0, 5);
        const prev5 = summaryRows.slice(5, 10);
        const recentAvg = recent5.length
            ? Number((recent5.reduce((sum, s) => sum + s.score_percentage, 0) / recent5.length).toFixed(1))
            : 0;
        const prevAvg = prev5.length
            ? Number((prev5.reduce((sum, s) => sum + s.score_percentage, 0) / prev5.length).toFixed(1))
            : 0;
        const avgScoreChange = Number((recentAvg - prevAvg).toFixed(1));

        const [data, total] = await qb
            .orderBy('session.submitted_at', 'DESC')
            .skip(skip)
            .take(limit)
            .getManyAndCount();

        return {
            summary: {
                avg_score: avgScore,
                avg_score_change: avgScoreChange,
                total_exams: totalExams,
            },
            data: data.map((item) => ({
                id: item.id,
                title: item.exam?.title || item.category?.category_name || 'Practice Session',
                mode: item.mode,
                score_percentage: item.score_percentage,
                passed: item.passed,
                pass_label: item.passed ? 'Passed' : 'Retake',
                correct_count: item.correct_count,
                incorrect_count: item.incorrect_count,
                total_questions: item.total_questions,
                time_taken_seconds: item.time_taken_seconds,
                time_spent_label: this.formatDurationLabel(item.time_taken_seconds || 0, false),
                submitted_at: item.submitted_at,
                category: item.category?.category_name || null,
                topic: item.topic?.topic_name || null,
                exam_title: item.exam?.title || null,
            })),
            meta: {
                total,
                page,
                limit,
                last_page: Math.ceil(total / limit),
                has_next_page: page < Math.ceil(total / limit),
                has_prev_page: page > 1,
            },
        };
    }

    async getTrends(userId: string, query: PracticeTrendQueryDto) {
        const days = query.period === '90d' ? 90 : 30;
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - days);
        startDate.setHours(0, 0, 0, 0);

        const sessions = await this.sessionRepository.find({
            where: {
                user: { id: userId },
                status: PracticeSessionStatus.COMPLETED,
            },
            relations: ['category'],
            order: { submitted_at: 'ASC' },
        });

        const filtered = sessions.filter(
            (item) => item.submitted_at && item.submitted_at >= startDate,
        );

        const trendPoints = filtered.map((item) => ({
            date: item.submitted_at?.toISOString().split('T')[0],
            accuracy: item.score_percentage,
            mode: item.mode,
        }));

        const averageAccuracy = filtered.length
            ? Number(
                (
                    filtered.reduce((sum, item) => sum + item.score_percentage, 0) /
                    filtered.length
                ).toFixed(1),
            )
            : 0;

        const recentAverage = filtered.slice(-3).length
            ? Number(
                (
                    filtered.slice(-3).reduce((sum, item) => sum + item.score_percentage, 0) /
                    filtered.slice(-3).length
                ).toFixed(1),
            )
            : averageAccuracy;

        const predictiveScore = recentAverage >= 75 ? 'Pass' : recentAverage >= 65 ? 'Borderline' : 'Needs Work';
        const predictiveLevel = recentAverage >= 75 ? 'High' : recentAverage >= 65 ? 'Moderate' : 'Low';

        const categoryPerformance = new Map<string, { name: string; total: number; correct: number }>();
        filtered.forEach((item) => {
            if (!item.category) return;
            const existing = categoryPerformance.get(item.category.id) || {
                name: item.category.category_name,
                total: 0,
                correct: 0,
            };
            existing.total += item.total_questions;
            existing.correct += item.correct_count;
            categoryPerformance.set(item.category.id, existing);
        });

        const sortedCategories = [...categoryPerformance.values()].sort((a, b) => {
            const aAcc = a.total ? a.correct / a.total : 0;
            const bAcc = b.total ? b.correct / b.total : 0;
            return bAcc - aAcc;
        });

        return {
            period: query.period || '30d',
            avg_accuracy: averageAccuracy,
            predictive_score: {
                label: predictiveScore,
                level: predictiveLevel,
            },
            trend_points: trendPoints,
            clinical_growth_insight: {
                strongest_area: sortedCategories[0]?.name || null,
                weakest_area: sortedCategories[sortedCategories.length - 1]?.name || null,
                narrative:
                    sortedCategories.length > 0
                        ? `Performance is strongest in ${sortedCategories[0].name} and needs the most reinforcement in ${sortedCategories[sortedCategories.length - 1].name}.`
                        : 'Complete more practice sessions to unlock insight analysis.',
            },
            milestones: filtered.slice(-5).reverse().map((item) => ({
                session_id: item.id,
                mode: item.mode,
                title:
                    item.mode === PracticeMode.EXAM
                        ? 'Full Mock Exam'
                        : 'Mastery Milestone',
                score_percentage: item.score_percentage,
                completed_at: item.submitted_at,
            })),
        };
    }

    async getExamTrends(userId: string, query: PracticeTrendQueryDto) {
        const days = query.period === '90d' ? 90 : 30;
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - days);
        startDate.setHours(0, 0, 0, 0);

        const sessions = await this.sessionRepository.find({
            where: {
                user: { id: userId },
                status: PracticeSessionStatus.COMPLETED,
                mode: PracticeMode.EXAM,
            },
            relations: ['category'],
            order: { submitted_at: 'ASC' },
        });

        const filtered = sessions.filter(
            (item) => item.submitted_at && item.submitted_at >= startDate,
        );

        const trendPoints = filtered.map((item) => ({
            date: item.submitted_at?.toISOString().split('T')[0],
            accuracy: item.score_percentage,
            mode: item.mode,
        }));

        const averageAccuracy = filtered.length
            ? Number(
                (
                    filtered.reduce((sum, item) => sum + item.score_percentage, 0) /
                    filtered.length
                ).toFixed(1),
            )
            : 0;

        const recentAverage = filtered.slice(-3).length
            ? Number(
                (
                    filtered.slice(-3).reduce((sum, item) => sum + item.score_percentage, 0) /
                    filtered.slice(-3).length
                ).toFixed(1),
            )
            : averageAccuracy;

        const predictiveScore = recentAverage >= 75 ? 'Pass' : recentAverage >= 65 ? 'Borderline' : 'Needs Work';
        const predictiveLevel = recentAverage >= 75 ? 'High' : recentAverage >= 65 ? 'Moderate' : 'Low';

        const categoryPerformance = new Map<string, { name: string; total: number; correct: number }>();
        filtered.forEach((item) => {
            if (!item.category) return;
            const existing = categoryPerformance.get(item.category.id) || {
                name: item.category.category_name,
                total: 0,
                correct: 0,
            };
            existing.total += item.total_questions;
            existing.correct += item.correct_count;
            categoryPerformance.set(item.category.id, existing);
        });

        const sortedCategories = [...categoryPerformance.values()].sort((a, b) => {
            const aAcc = a.total ? a.correct / a.total : 0;
            const bAcc = b.total ? b.correct / b.total : 0;
            return bAcc - aAcc;
        });

        return {
            period: query.period || '30d',
            avg_accuracy: averageAccuracy,
            predictive_score: {
                label: predictiveScore,
                level: predictiveLevel,
            },
            trend_points: trendPoints,
            clinical_growth_insight: {
                strongest_area: sortedCategories[0]?.name || null,
                weakest_area: sortedCategories[sortedCategories.length - 1]?.name || null,
                narrative:
                    sortedCategories.length > 0
                        ? `Performance is strongest in ${sortedCategories[0].name} and needs the most reinforcement in ${sortedCategories[sortedCategories.length - 1].name}.`
                        : 'Complete more practice sessions to unlock insight analysis.',
            },
            milestones: filtered.slice(-5).reverse().map((item) => ({
                session_id: item.id,
                mode: item.mode,
                title:
                    item.mode === PracticeMode.EXAM
                        ? 'Full Mock Exam'
                        : 'Mastery Milestone',
                score_percentage: item.score_percentage,
                completed_at: item.submitted_at,
            })),
        };
    }

    async getUiProgressTrends(userId: string, query: UiPracticeTrendQueryDto) {
        const period = query.period || '30d';
        const days = period === '90d' ? 90 : 30;
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - days);
        startDate.setHours(0, 0, 0, 0);

        const prevEndDate = new Date(startDate);
        prevEndDate.setDate(prevEndDate.getDate() - 1);
        prevEndDate.setHours(23, 59, 59, 999);
        const prevStartDate = new Date(prevEndDate);
        prevStartDate.setDate(prevStartDate.getDate() - (days - 1));
        prevStartDate.setHours(0, 0, 0, 0);

        const sessions = await this.sessionRepository.find({
            where: {
                user: { id: userId },
                status: PracticeSessionStatus.COMPLETED,
            },
            relations: ['category'],
            order: { submitted_at: 'ASC' },
        });

        const filtered = sessions.filter(
            (item) => item.submitted_at && item.submitted_at >= startDate,
        );

        const previousFiltered = sessions.filter(
            (item) =>
                item.submitted_at &&
                item.submitted_at >= prevStartDate &&
                item.submitted_at <= prevEndDate,
        );

        const averageAccuracy = filtered.length
            ? Number(
                (
                    filtered.reduce((sum, item) => sum + item.score_percentage, 0) /
                    filtered.length
                ).toFixed(1),
            )
            : 0;

        const previousAvgAccuracy = previousFiltered.length
            ? Number(
                (
                    previousFiltered.reduce((sum, item) => sum + item.score_percentage, 0) /
                    previousFiltered.length
                ).toFixed(1),
            )
            : 0;

        const avgAccuracyChange = Number((averageAccuracy - previousAvgAccuracy).toFixed(1));

        const recentAverage = filtered.slice(-3).length
            ? Number(
                (
                    filtered.slice(-3).reduce((sum, item) => sum + item.score_percentage, 0) /
                    filtered.slice(-3).length
                ).toFixed(1),
            )
            : averageAccuracy;

        const predictiveScore = recentAverage >= 75 ? 'Pass' : recentAverage >= 65 ? 'Borderline' : 'Needs Work';
        const predictiveLevel = recentAverage >= 75 ? 'High' : recentAverage >= 65 ? 'Moderate' : 'Low';

        const trendPoints = filtered.map((item) => ({
            date: item.submitted_at?.toISOString().split('T')[0],
            accuracy: item.score_percentage,
            mode: item.mode,
        }));

        const categoryPerformance = new Map<string, { name: string; total: number; correct: number }>();
        filtered.forEach((item) => {
            if (!item.category) return;
            const existing = categoryPerformance.get(item.category.id) || {
                name: item.category.category_name,
                total: 0,
                correct: 0,
            };
            existing.total += item.total_questions;
            existing.correct += item.correct_count;
            categoryPerformance.set(item.category.id, existing);
        });

        const sortedCategories = [...categoryPerformance.values()].sort((a, b) => {
            const aAcc = a.total ? a.correct / a.total : 0;
            const bAcc = b.total ? b.correct / b.total : 0;
            return bAcc - aAcc;
        });

        const positiveVariance = Math.max(avgAccuracyChange, 0);
        const percentile = Math.min(99, Math.round(recentAverage));

        return {
            period,
            avg_accuracy: averageAccuracy,
            avg_accuracy_change: avgAccuracyChange,
            predictive_score: {
                label: predictiveScore,
                level: predictiveLevel,
            },
            trend_points: trendPoints,
            clinical_growth_insight: {
                strongest_area: sortedCategories[0]?.name || null,
                weakest_area: sortedCategories[sortedCategories.length - 1]?.name || null,
                narrative:
                    sortedCategories.length > 0
                        ? `Performance is strongest in ${sortedCategories[0].name} and needs the most reinforcement in ${sortedCategories[sortedCategories.length - 1].name}.`
                        : 'Complete more practice sessions to unlock insight analysis.',
                diagnostic_report: {
                    variance_percentage: positiveVariance,
                    percentile,
                    strongest_areas: sortedCategories.slice(0, 2).map((c) => c.name),
                    narrative:
                        positiveVariance > 0
                            ? `Quantitative analysis indicates a significant ${positiveVariance.toFixed(1)}% positive variance in diagnostic reasoning. Proficiency in ${sortedCategories.slice(0, 2).map((c) => c.name).join(' and ')} modules has reached the ${percentile}th percentile benchmark for first-time exam success.`
                            : 'Complete more practice sessions to generate your diagnostic report.',
                },
            },
            milestones: filtered.slice(-5).reverse().map((item) => ({
                session_id: item.id,
                mode: item.mode,
                title:
                    item.mode === PracticeMode.EXAM
                        ? 'Full Mock Exam'
                        : 'Mastery Milestone',
                score_percentage: item.score_percentage,
                completed_at: item.submitted_at,
            })),
        };
    }

    @Cron('0 10 * * *')
    async sendPracticeStreakReminders() {
        const threeDaysAgo = new Date();
        threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

        const activeUsers = await this.userRepository.find({
            where: { role: 'student' },
            select: ['id', 'fullName', 'fcm_token'],
        });

        for (const user of activeUsers) {
            const recentAnswer = await this.sessionQuestionRepository.findOne({
                where: {
                    session: { user: { id: user.id } },
                    answered_at: MoreThan(threeDaysAgo),
                },
            });

            if (!recentAnswer) {
                const hasAnyActivity = await this.sessionQuestionRepository.findOne({
                    where: {
                        session: { user: { id: user.id } },
                        answered_at: MoreThan(new Date(0)),
                    },
                });

                if (hasAnyActivity) {
                    this.notificationService.sendToUser({
                        userId: user.id,
                        fcmToken: user.fcm_token,
                        title: 'Keep Your Streak Alive!',
                        body: `Hey ${user.fullName || 'Nurse'}, you haven't practiced in 3 days. Jump back in to stay exam-ready!`,
                        type: 'streak_reminder',
                        data: { userId: user.id },
                    });
                }
            }
        }
    }
}
