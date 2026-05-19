import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { PracticeSessionStatus } from 'src/practice/enums/practice-session-status.enum';
import { PracticeSessionQuestion } from 'src/practice/entity/practice-session-question.entity';
import {
	QuestionPerformanceQueryDto,
	QuestionPerformanceTimeRange,
} from './dto/question-performance-query.dto';

interface RangeWindow {
	startDate: Date | null;
	endDate: Date;
	label: string;
	trendCurrentStart: Date;
	trendCurrentEnd: Date;
	trendPreviousStart: Date;
	trendPreviousEnd: Date;
}

interface AggregateSummary {
	totalResponses: number;
	correctResponses: number;
	questionsAnalyzed: number;
	categoriesCovered: number;
}

interface RankedQuestionRow {
	questionId: string;
	topic: string | null;
	difficulty: string | null;
	attempts: number;
	correctCount: number;
	accuracyPercent: number;
}

interface EngagementGraphRow {
	questionId: string;
	topic: string | null;
	difficulty: string | null;
	studentsAnswered: number;
	studentsCorrect: number;
	accuracyPercent: number;
}

interface StudentRankedQuestionRow {
	questionId: string;
	topic: string | null;
	studentsAnswered: number;
	studentsCorrect: number;
	accuracyPercent: number;
}

interface StudentRankedQuestionResult {
	rows: StudentRankedQuestionRow[];
	total: number;
}

@Injectable()
export class QuestionPerformanceService {
	constructor(
		@InjectRepository(PracticeSessionQuestion)
		private readonly sessionQuestionRepository: Repository<PracticeSessionQuestion>,
	) {}

	async getStats(query: QuestionPerformanceQueryDto) {
		const timeRange = this.getTimeRange(query.timeRange);
		const rangeWindow = this.getRangeWindow(timeRange);
		const minAttempts = this.getMinAttempts(query.minAttempts);

		const [summary, trendCurrent, trendPrevious, flaggedRows, previousFlaggedRows] = await Promise.all([
			this.getSummary(rangeWindow.startDate, rangeWindow.endDate),
			this.getSummary(rangeWindow.trendCurrentStart, rangeWindow.trendCurrentEnd),
			this.getSummary(rangeWindow.trendPreviousStart, rangeWindow.trendPreviousEnd),
			this.getRankedQuestionRows({
				startDate: rangeWindow.startDate,
				endDate: rangeWindow.endDate,
				minAttempts,
			}),
			this.getRankedQuestionRows({
				startDate: rangeWindow.trendPreviousStart,
				endDate: rangeWindow.trendPreviousEnd,
				minAttempts,
			}),
		]);

		const currentAccuracy = this.toPercentage(summary.correctResponses, summary.totalResponses);
		const currentTrendAccuracy = this.toPercentage(
			trendCurrent.correctResponses,
			trendCurrent.totalResponses,
		);
		const previousTrendAccuracy = this.toPercentage(
			trendPrevious.correctResponses,
			trendPrevious.totalResponses,
		);
		const trend = Number((currentTrendAccuracy - previousTrendAccuracy).toFixed(2));
		const flaggedItems = flaggedRows.filter((row) => row.accuracyPercent < 40).length;
		const previousFlaggedItems = previousFlaggedRows.filter(
			(row) => row.accuracyPercent < 40,
		).length;

		const questionsTrendPercentage = this.calculatePercentageChange(
			trendCurrent.questionsAnalyzed,
			trendPrevious.questionsAnalyzed,
		);
		const responsesTrendPercentage = this.calculatePercentageChange(
			trendCurrent.totalResponses,
			trendPrevious.totalResponses,
		);
		const flaggedTrendPercentage = this.calculatePercentageChange(
			flaggedItems,
			previousFlaggedItems,
		);

		return {
			message: 'Question performance stats fetched successfully',
			filter: { timeRange, label: rangeWindow.label },
			data: {
				avg_accuracy: Number(currentAccuracy.toFixed(1)),
				accuracy_trend: trend,
				accuracy_trend_percent: Number(trend.toFixed(1)),
				trend_label: trend >= 0 ? 'Up from' : 'Down from',
				previous_accuracy: Number(previousTrendAccuracy.toFixed(1)),
				questions_analyzed: summary.questionsAnalyzed,
				questions_analyzed_trend_percent: questionsTrendPercentage,
				questions_analyzed_note: `Across ${summary.categoriesCovered} categories`,
				total_responses: summary.totalResponses,
				total_responses_trend_percent: responsesTrendPercentage,
				total_responses_note:
					responsesTrendPercentage >= 0
						? 'Engagement is growing'
						: 'Engagement is slowing',
				flagged_items: flaggedItems,
				flagged_items_trend_percent: flaggedTrendPercentage,
				flagged_note: `Questions below 40% accuracy (min ${minAttempts} attempts)`,
			},
		};
	}

	async getEngagementGraph(query: QuestionPerformanceQueryDto) {
		const timeRange = this.getTimeRange(query.timeRange);
		const rangeWindow = this.getRangeWindow(timeRange);
		const minStudents = Math.max(2, this.getMinAttempts(query.minAttempts, 2));
		const limit = this.getLimit(query.limit, 20);

		const qualifiedRows = await this.getEngagementGraphRows({
			startDate: rangeWindow.startDate,
			endDate: rangeWindow.endDate,
			minStudents,
		});

		const rows = qualifiedRows.slice(0, limit);
		const totalQualifiedStudents = qualifiedRows.reduce(
			(sum, row) => sum + row.studentsAnswered,
			0,
		);

		const graphData = rows.map((row) => {
			const studentsAnswered = row.studentsAnswered;
			const accuracyPercent = Number(row.accuracyPercent.toFixed(1));
			const volume = this.getVolumeProfileByStudents(studentsAnswered);

			return {
				question_id: row.questionId,
				topic: row.topic || 'Unknown',
				difficulty: row.difficulty || 'Unknown',
				x_accuracy_percent: accuracyPercent,
				y_engagement_students: studentsAnswered,
				accuracy_percent: accuracyPercent,
				engagement_students: studentsAnswered,
				engagement_percentage:
					totalQualifiedStudents > 0
						? Number(((studentsAnswered / totalQualifiedStudents) * 100).toFixed(2))
						: 0,
				students_answered: studentsAnswered,
				students_correct: row.studentsCorrect,
				volume_category: volume.category,
				bubble_size: volume.score,
			};
		});

		return {
			message: 'Engagement vs difficulty graph fetched successfully',
			filter: { timeRange, label: rangeWindow.label },
			data: {
				legend: ['Regular', 'High Volume'],
				graph_data: graphData,
				summary: {
					returned_points: graphData.length,
					total_qualified_questions: qualifiedRows.length,
					min_students_applied: minStudents,
				},
			},
		};
	}

	async getHardestQuestions(query: QuestionPerformanceQueryDto) {
		const page = this.getPage(query.page);
		const limit = this.getLimit(query.limit, 10);
		const hardestResult = await this.getStudentRankedQuestionRows({
			page,
			limit,
			order: 'accuracy_asc',
			difficultyLevels: ['Advanced'],
		});

		const hardestWithAccuracy = hardestResult.rows.map((row) => ({
			question_id: row.questionId,
			topic: row.topic || 'Unknown',
			accuracy_percent: Number(row.accuracyPercent.toFixed(1)),
			answered: row.studentsAnswered,
		}));

		return {
			message: 'Hardest questions fetched successfully',
			meta: this.buildPaginationMeta(hardestResult.total, page, limit),
			data: {
				title: `Top ${limit} Hardest Questions`,
				hardest_questions: hardestWithAccuracy,
			},
		};
	}

	async getEasiestQuestions(query: QuestionPerformanceQueryDto) {
		const page = this.getPage(query.page);
		const limit = this.getLimit(query.limit, 10);
		const easiestResult = await this.getStudentRankedQuestionRows({
			page,
			limit,
			order: 'accuracy_desc',
			difficultyLevels: ['Easy', 'Intermediate'],
		});

		const easiestWithAccuracy = easiestResult.rows.map((row) => ({
			question_id: row.questionId,
			topic: row.topic || 'Unknown',
			accuracy_percent: Number(row.accuracyPercent.toFixed(1)),
			answered: row.studentsAnswered,
		}));

		return {
			message: 'Easiest questions fetched successfully',
			meta: this.buildPaginationMeta(easiestResult.total, page, limit),
			data: {
				title: `Top ${limit} Easiest Questions`,
				easiest_questions: easiestWithAccuracy,
			},
		};
	}

	private getTimeRange(timeRange?: QuestionPerformanceTimeRange): QuestionPerformanceTimeRange {
		return timeRange || 'all';
	}

	private getMinAttempts(minAttempts?: number, defaultValue = 5): number {
		return minAttempts && minAttempts > 0 ? minAttempts : defaultValue;
	}

	private getLimit(limit: number | undefined, fallback: number): number {
		if (!limit || limit <= 0) {
			return fallback;
		}

		return limit;
	}

	private getPage(page?: number): number {
		if (!page || page <= 0) {
			return 1;
		}

		return page;
	}

	private getDateLabel(timeRange: QuestionPerformanceTimeRange): string {
		switch (timeRange) {
			case '7d':
				return 'Last 7 days';
			case '30d':
				return 'Last 30 days';
			case '90d':
				return 'Last 90 days';
			case '6months':
				return 'Last 6 months';
			case 'year':
				return 'Last year';
			default:
				return 'All time';
		}
	}

	private getRangeWindow(timeRange: QuestionPerformanceTimeRange): RangeWindow {
		const now = new Date();
		now.setHours(23, 59, 59, 999);

		const label = this.getDateLabel(timeRange);
		if (timeRange === 'all') {
			const trendCurrentStart = new Date(now);
			trendCurrentStart.setDate(trendCurrentStart.getDate() - 29);
			trendCurrentStart.setHours(0, 0, 0, 0);

			const trendCurrentEnd = new Date(now);
			const trendRangeMs =
				trendCurrentEnd.getTime() - trendCurrentStart.getTime() + 1;
			const trendPreviousEnd = new Date(trendCurrentStart.getTime() - 1);
			const trendPreviousStart = new Date(
				trendPreviousEnd.getTime() - trendRangeMs + 1,
			);

			return {
				startDate: null,
				endDate: now,
				label,
				trendCurrentStart,
				trendCurrentEnd,
				trendPreviousStart,
				trendPreviousEnd,
			};
		}

		const startDate = new Date(now);
		switch (timeRange) {
			case '7d':
				startDate.setDate(startDate.getDate() - 6);
				break;
			case '30d':
				startDate.setDate(startDate.getDate() - 29);
				break;
			case '90d':
				startDate.setDate(startDate.getDate() - 89);
				break;
			case '6months':
				startDate.setMonth(startDate.getMonth() - 6);
				startDate.setDate(startDate.getDate() + 1);
				break;
			case 'year':
				startDate.setFullYear(startDate.getFullYear() - 1);
				startDate.setDate(startDate.getDate() + 1);
				break;
			default:
				break;
		}

		startDate.setHours(0, 0, 0, 0);
		const endDate = new Date(now);

		const rangeMs = endDate.getTime() - startDate.getTime() + 1;
		const trendPreviousEnd = new Date(startDate.getTime() - 1);
		const trendPreviousStart = new Date(
			trendPreviousEnd.getTime() - rangeMs + 1,
		);

		return {
			startDate,
			endDate,
			label,
			trendCurrentStart: startDate,
			trendCurrentEnd: endDate,
			trendPreviousStart,
			trendPreviousEnd,
		};
	}

	private createBaseQuestionQuery(
		startDate: Date | null,
		endDate: Date,
	): SelectQueryBuilder<PracticeSessionQuestion> {
		const qb = this.sessionQuestionRepository
			.createQueryBuilder('sq')
			.innerJoin('sq.session', 'session')
			.innerJoin('sq.question', 'q')
			.leftJoin('q.category', 'category')
			.leftJoin('q.topic', 'topic')
			.leftJoin('q.difficulty', 'difficulty')
			.where('sq.answered_at IS NOT NULL')
			.andWhere('sq.is_correct IS NOT NULL')
			.andWhere('q.status = :questionStatus', { questionStatus: true })
			.andWhere('session.status = :completedStatus', {
				completedStatus: PracticeSessionStatus.COMPLETED,
			});

		if (startDate) {
			qb.andWhere('sq.answered_at >= :startDate', { startDate });
		}

		qb.andWhere('sq.answered_at <= :endDate', { endDate });

		return qb;
	}

	private async getSummary(
		startDate: Date | null,
		endDate: Date,
	): Promise<AggregateSummary> {
		const raw = await this.createBaseQuestionQuery(startDate, endDate)
			.select('COUNT(sq.id)', 'totalResponses')
			.addSelect('SUM(CASE WHEN sq.is_correct = true THEN 1 ELSE 0 END)', 'correctResponses')
			.addSelect('COUNT(DISTINCT q.id)', 'questionsAnalyzed')
			.addSelect('COUNT(DISTINCT category.id)', 'categoriesCovered')
			.getRawOne<{
				totalResponses: string;
				correctResponses: string;
				questionsAnalyzed: string;
				categoriesCovered: string;
			}>();

		return {
			totalResponses: this.toInteger(raw?.totalResponses),
			correctResponses: this.toInteger(raw?.correctResponses),
			questionsAnalyzed: this.toInteger(raw?.questionsAnalyzed),
			categoriesCovered: this.toInteger(raw?.categoriesCovered),
		};
	}

	private async getRankedQuestionRows(params: {
		startDate: Date | null;
		endDate: Date;
		minAttempts: number;
		limit?: number;
		order?: 'accuracy_asc' | 'accuracy_desc' | 'attempts_desc';
	}): Promise<RankedQuestionRow[]> {
		const qb = this.createBaseQuestionQuery(params.startDate, params.endDate)
			.select('q.question_id', 'questionId')
			.addSelect('COALESCE(topic.topic_name, category.category_name)', 'topic')
			.addSelect('difficulty.level_name', 'difficulty')
			.addSelect('COUNT(sq.id)', 'attempts')
			.addSelect('SUM(CASE WHEN sq.is_correct = true THEN 1 ELSE 0 END)', 'correctCount')
			.addSelect(
				'(SUM(CASE WHEN sq.is_correct = true THEN 1 ELSE 0 END) * 100.0) / NULLIF(COUNT(sq.id), 0)',
				'accuracyPercent',
			)
			.groupBy('q.id')
			.addGroupBy('q.question_id')
			.addGroupBy('topic.topic_name')
			.addGroupBy('category.category_name')
			.addGroupBy('difficulty.level_name')
			.having('COUNT(sq.id) >= :minAttempts', { minAttempts: params.minAttempts });
		const accuracySortExpression =
			'(SUM(CASE WHEN sq.is_correct = true THEN 1 ELSE 0 END) * 100.0) / NULLIF(COUNT(sq.id), 0)';
		const attemptsSortExpression = 'COUNT(sq.id)';

		if (params.order === 'accuracy_asc') {
			qb.orderBy(accuracySortExpression, 'ASC').addOrderBy(attemptsSortExpression, 'DESC');
		} else if (params.order === 'attempts_desc') {
			qb.orderBy(attemptsSortExpression, 'DESC').addOrderBy(accuracySortExpression, 'ASC');
		} else {
			qb.orderBy(accuracySortExpression, 'DESC').addOrderBy(attemptsSortExpression, 'DESC');
		}

		if (params.limit) {
			qb.limit(params.limit);
		}

		const rows = await qb.getRawMany<{
			questionId: string;
			topic: string | null;
			difficulty: string | null;
			attempts: string;
			correctCount: string;
			accuracyPercent: string;
		}>();

		return rows.map((row) => ({
			questionId: row.questionId,
			topic: row.topic,
			difficulty: row.difficulty,
			attempts: this.toInteger(row.attempts),
			correctCount: this.toInteger(row.correctCount),
			accuracyPercent: this.toNumber(row.accuracyPercent),
		}));
	}

	private async getEngagementGraphRows(params: {
		startDate: Date | null;
		endDate: Date;
		minStudents: number;
	}): Promise<EngagementGraphRow[]> {
		const qb = this.createBaseQuestionQuery(params.startDate, params.endDate)
			.select('q.question_id', 'questionId')
			.addSelect('COALESCE(topic.topic_name, category.category_name)', 'topic')
			.addSelect('difficulty.level_name', 'difficulty')
			.addSelect('COUNT(DISTINCT session.user_id)', 'studentsAnswered')
			.addSelect(
				'COUNT(DISTINCT CASE WHEN sq.is_correct = true THEN session.user_id END)',
				'studentsCorrect',
			)
			.addSelect(
				'(COUNT(DISTINCT CASE WHEN sq.is_correct = true THEN session.user_id END) * 100.0) / NULLIF(COUNT(DISTINCT session.user_id), 0)',
				'accuracyPercent',
			)
			.groupBy('q.id')
			.addGroupBy('q.question_id')
			.addGroupBy('topic.topic_name')
			.addGroupBy('category.category_name')
			.addGroupBy('difficulty.level_name')
			.having('COUNT(DISTINCT session.user_id) >= :minStudents', {
				minStudents: params.minStudents,
			})
			.orderBy('COUNT(DISTINCT session.user_id)', 'DESC')
			.addOrderBy(
				'(COUNT(DISTINCT CASE WHEN sq.is_correct = true THEN session.user_id END) * 100.0) / NULLIF(COUNT(DISTINCT session.user_id), 0)',
				'ASC',
			);

		const rows = await qb.getRawMany<{
			questionId: string;
			topic: string | null;
			difficulty: string | null;
			studentsAnswered: string;
			studentsCorrect: string;
			accuracyPercent: string;
		}>();

		return rows.map((row) => ({
			questionId: row.questionId,
			topic: row.topic,
			difficulty: row.difficulty,
			studentsAnswered: this.toInteger(row.studentsAnswered),
			studentsCorrect: this.toInteger(row.studentsCorrect),
			accuracyPercent: this.toNumber(row.accuracyPercent),
		}));
	}

	private async getStudentRankedQuestionRows(params: {
		page: number;
		limit?: number;
		order: 'accuracy_asc' | 'accuracy_desc';
		difficultyLevels: string[];
	}): Promise<StudentRankedQuestionResult> {
		const endDate = new Date();
		endDate.setHours(23, 59, 59, 999);
		const offset = (params.page - 1) * (params.limit || 10);

		const qb = this.createBaseQuestionQuery(null, endDate)
			.select('q.question_id', 'questionId')
			.addSelect('COALESCE(topic.topic_name, category.category_name)', 'topic')
			.addSelect('difficulty.level_name', 'difficulty')
			.addSelect('COUNT(DISTINCT session.user_id)', 'studentsAnswered')
			.addSelect(
				'COUNT(DISTINCT CASE WHEN sq.is_correct = true THEN session.user_id END)',
				'studentsCorrect',
			)
			.addSelect(
				'(COUNT(DISTINCT CASE WHEN sq.is_correct = true THEN session.user_id END) * 100.0) / NULLIF(COUNT(DISTINCT session.user_id), 0)',
				'accuracyPercent',
			)
			.groupBy('q.id')
			.addGroupBy('q.question_id')
			.addGroupBy('topic.topic_name')
			.addGroupBy('category.category_name')
			.addGroupBy('difficulty.level_name')
			.andWhere('difficulty.level_name IN (:...difficultyLevels)', {
				difficultyLevels: params.difficultyLevels,
			});
		const studentAccuracySortExpression =
			'(COUNT(DISTINCT CASE WHEN sq.is_correct = true THEN session.user_id END) * 100.0) / NULLIF(COUNT(DISTINCT session.user_id), 0)';
		const studentAnsweredSortExpression = 'COUNT(DISTINCT session.user_id)';

		const totalRows = await qb.clone().getRawMany<{
			questionId: string;
		}>();
		const total = totalRows.length;

		if (params.order === 'accuracy_asc') {
			qb.orderBy(studentAccuracySortExpression, 'ASC').addOrderBy(studentAnsweredSortExpression, 'DESC');
		} else {
			qb.orderBy(studentAccuracySortExpression, 'DESC').addOrderBy(studentAnsweredSortExpression, 'DESC');
		}

		if (params.limit) {
			qb.offset(offset).limit(params.limit);
		}

		const rows = await qb.getRawMany<{
			questionId: string;
			topic: string | null;
			studentsAnswered: string;
			studentsCorrect: string;
			accuracyPercent: string;
		}>();

		return {
			total,
			rows: rows.map((row) => ({
				questionId: row.questionId,
				topic: row.topic,
				studentsAnswered: this.toInteger(row.studentsAnswered),
				studentsCorrect: this.toInteger(row.studentsCorrect),
				accuracyPercent: this.toNumber(row.accuracyPercent),
			})),
		};
	}

	private buildPaginationMeta(total: number, page: number, limit: number) {
		const lastPage = Math.max(1, Math.ceil(total / limit));

		return {
			total,
			page,
			limit,
			last_page: lastPage,
			has_next_page: page < lastPage,
			has_prev_page: page > 1,
		};
	}

	private getPercentileThreshold(values: number[], percentile: number): number {
		if (!values.length) {
			return 0;
		}

		const sorted = [...values].sort((a, b) => a - b);
		const rank = Math.ceil((percentile / 100) * sorted.length) - 1;
		const index = Math.max(0, Math.min(rank, sorted.length - 1));

		return sorted[index];
	}

	private getVolumeProfileByStudents(students: number): {
		score: number;
		category: 'Regular' | 'High Volume';
	} {
		const normalizedStudents = Math.max(0, students);

		if (normalizedStudents >= 5) {
			return { score: 100, category: 'High Volume' };
		}

		if (normalizedStudents <= 1) {
			return { score: 0, category: 'Regular' };
		}

		// 2=>40, 3=>60, 4=>80
		return {
			score: Math.min(80, normalizedStudents * 20),
			category: 'Regular',
		};
	}

	private toInteger(value: string | number | null | undefined): number {
		if (value === null || value === undefined) {
			return 0;
		}

		const parsed = Number(value);
		return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
	}

	private toNumber(value: string | number | null | undefined): number {
		if (value === null || value === undefined) {
			return 0;
		}

		const parsed = Number(value);
		return Number.isFinite(parsed) ? parsed : 0;
	}

	private toPercentage(correct: number, total: number): number {
		if (!total) {
			return 0;
		}

		return Number(((correct / total) * 100).toFixed(2));
	}

	private calculatePercentageChange(current: number, previous: number): number {
		if (previous <= 0) {
			if (current <= 0) {
				return 0;
			}

			return 100;
		}

		return Number((((current - previous) / previous) * 100).toFixed(1));
	}
}
