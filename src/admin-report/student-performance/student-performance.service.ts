import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ExamResult } from 'src/exam/entity/exam-result.entity';

@Injectable()
export class StudentPerformanceService {
	constructor(
		@InjectRepository(ExamResult)
		private readonly examResultRepository: Repository<ExamResult>,
	) {}

	private getPeriodRange(timeRange: string = 'all'): {
		currentStart: Date | null;
		currentEnd: Date;
		previousStart: Date | null;
		previousEnd: Date | null;
		label: string;
	} {
		const now = new Date();
		let currentStart: Date | null = null;
		let previousStart: Date | null = null;
		let previousEnd: Date | null = null;
		let label = 'All time';

		if (timeRange === '6months') {
			currentStart = new Date(now);
			currentStart.setMonth(currentStart.getMonth() - 6);

			previousEnd = new Date(currentStart);
			previousStart = new Date(currentStart);
			previousStart.setMonth(previousStart.getMonth() - 6);
			label = 'Last 6 months';
		} else if (timeRange === 'year') {
			currentStart = new Date(now);
			currentStart.setFullYear(currentStart.getFullYear() - 1);

			previousEnd = new Date(currentStart);
			previousStart = new Date(currentStart);
			previousStart.setFullYear(previousStart.getFullYear() - 1);
			label = 'Last year';
		}

		return {
			currentStart,
			currentEnd: now,
			previousStart,
			previousEnd,
			label,
		};
	}

	private getDateFilter(timeRange: string = 'all'): { startDate: Date | null; label: string } {
		const now = new Date();
		let startDate: Date | null = null;
		let label = 'All time';

		if (timeRange === '6months') {
			startDate = new Date();
			startDate.setMonth(startDate.getMonth() - 6);
			label = 'Last 6 months';
		} else if (timeRange === 'year') {
			startDate = new Date();
			startDate.setFullYear(startDate.getFullYear() - 1);
			label = 'Last year';
		}

		return { startDate, label };
	}

	async getStats(timeRange: string = 'all') {
		const { currentStart, currentEnd, previousStart, previousEnd, label } = this.getPeriodRange(timeRange);

		const [overall, topicScores, passTime, previousPassTime] = await Promise.all([
			this.examResultRepository
				.createQueryBuilder('result')
				.select('AVG(CASE WHEN result.result = :pass THEN 100 ELSE 0 END)', 'successRate')
				.addSelect('AVG((result.correct_answers * 100.0) / NULLIF(result.total_questions, 0))', 'avgAccuracy')
				.addSelect('COUNT(result.id)', 'totalAttempts')
				.where(currentStart ? 'result.date_taken >= :currentStart' : '1=1', currentStart ? { currentStart } : {})
				.andWhere('result.date_taken <= :currentEnd', { currentEnd })
				.setParameter('pass', 'Pass')
				.getRawOne(),
			this.examResultRepository
				.createQueryBuilder('result')
				.leftJoin('result.exam', 'exam')
				.leftJoin('exam.topic', 'topic')
				.select('topic.topic_name', 'topicName')
				.addSelect('AVG(result.score)', 'avgScore')
				.where('topic.id IS NOT NULL')
				.andWhere(currentStart ? 'result.date_taken >= :currentStart' : '1=1', currentStart ? { currentStart } : {})
				.andWhere('result.date_taken <= :currentEnd', { currentEnd })
				.groupBy('topic.id')
				.addGroupBy('topic.topic_name')
				.orderBy('AVG(result.score)', 'DESC')
				.getRawMany(),
			this.examResultRepository
				.createQueryBuilder('result')
				.select('AVG(result.time_spent_minutes)', 'avgPassMinutes')
				.where('result.result = :pass', { pass: 'Pass' })
				.andWhere('result.time_spent_minutes IS NOT NULL')
				.andWhere(currentStart ? 'result.date_taken >= :currentStart' : '1=1', currentStart ? { currentStart } : {})
				.andWhere('result.date_taken <= :currentEnd', { currentEnd })
				.getRawOne(),
			this.examResultRepository
				.createQueryBuilder('result')
				.select('AVG(result.time_spent_minutes)', 'avgPassMinutes')
				.where('result.result = :pass', { pass: 'Pass' })
				.andWhere('result.time_spent_minutes IS NOT NULL')
				.andWhere(previousStart && previousEnd ? 'result.date_taken >= :previousStart AND result.date_taken < :previousEnd' : '1=0', {
					previousStart,
					previousEnd,
				})
				.getRawOne(),
		]);

		const highestScoring = topicScores[0] || {};
		const lowestScoring = topicScores[topicScores.length - 1] || {};
		const avgPassMinutes = parseFloat(passTime?.avgPassMinutes) || 0;
		const avgPassDays = avgPassMinutes > 0 ? avgPassMinutes / (24 * 60) : 0;
		const previousAvgPassMinutes = parseFloat(previousPassTime?.avgPassMinutes) || 0;
		const timeTrendPercent =
			previousAvgPassMinutes > 0
				? Number((((previousAvgPassMinutes - avgPassMinutes) / previousAvgPassMinutes) * 100).toFixed(1))
				: null;

		return {
			message: 'Student performance stats fetched successfully',
			filter: { timeRange, label },
			data: {
				avg_time_to_pass: {
					days: Number(avgPassDays.toFixed(1)),
					minutes: Math.round(avgPassMinutes),
					trend_percent: timeTrendPercent,
				},
				highest_scoring_topic: {
					name: highestScoring.topicName || 'N/A',
					score: Math.round(parseFloat(highestScoring.avgScore) || 0),
				},
				lowest_scoring_topic: {
					name: lowestScoring.topicName || 'N/A',
					score: Math.round(parseFloat(lowestScoring.avgScore) || 0),
				},
				success_rate: Math.round(parseFloat(overall?.successRate) || 0),
				avg_accuracy: Math.round(parseFloat(overall?.avgAccuracy) || 0),
				total_attempts: parseInt(overall?.totalAttempts, 10) || 0,
			},
		};
	}

	private generateMonths(monthCount: number): { key: string; label: string }[] {
		const months: { key: string; label: string }[] = [];
		const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
		const now = new Date();

		for (let i = monthCount - 1; i >= 0; i--) {
			const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
			const year = date.getFullYear();
			const monthIndex = date.getMonth();
			const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
			const label = `${monthNames[monthIndex]} ${year}`;
			months.push({ key, label });
		}

		return months;
	}

	async getSuccessOverview(timeRange: string = 'all') {
		const { startDate, label } = this.getDateFilter(timeRange);
		const monthCount = timeRange === '6months' ? 6 : 12;
		const allMonths = this.generateMonths(monthCount);

		const rows = await this.examResultRepository
			.createQueryBuilder('result')
			.leftJoin('result.user', 'user')
			.leftJoin('user.license_type', 'license')
			.select("TO_CHAR(result.date_taken, 'YYYY-MM')", 'month')
			.addSelect('license.license_name', 'licenseType')
			.addSelect('COUNT(result.id)', 'attemptCount')
			.addSelect('COUNT(CASE WHEN result.result = :pass THEN 1 END)', 'passCount')
			.addSelect('AVG(result.score)', 'avgScore')
			.where(startDate ? 'result.date_taken >= :startDate' : '1=1', startDate ? { startDate } : {})
			.andWhere('license.license_name IN (:...licenses)', { licenses: ['RN', 'LPN'] })
			.setParameter('pass', 'Pass')
			.groupBy("TO_CHAR(result.date_taken, 'YYYY-MM')")
			.addGroupBy('license.license_name')
			.orderBy('month', 'ASC')
			.getRawMany();

		// Create a map of month+license -> data for quick lookup
		const dataMap = new Map<string, any>();
		rows.forEach((row) => {
			const key = `${row.month}|${row.licenseType}`;
			dataMap.set(key, row);
		});

		// Generate complete chart with all months and licenses
		const chart: any[] = [];
		allMonths.forEach((monthObj) => {
			['RN', 'LPN'].forEach((license) => {
				const key = `${monthObj.key}|${license}`;
				const data = dataMap.get(key);

				if (data) {
					const attempts = parseInt(data.attemptCount, 10) || 0;
					const passed = parseInt(data.passCount, 10) || 0;
					chart.push({
						month: monthObj.label,
						license_type: license,
						pass_rate: attempts > 0 ? Math.round((passed / attempts) * 100) : 0,
						avg_score: Math.round(parseFloat(data.avgScore) || 0),
						attempts,
					});
				} else {
					// Add placeholder for missing month-license combination
					chart.push({
						month: monthObj.label,
						license_type: license,
						pass_rate: 0,
						avg_score: 0,
						attempts: 0,
					});
				}
			});
		});

		const totals = rows.reduce(
			(acc, row) => {
				const license = row.licenseType === 'RN' ? 'rn' : 'lpn';
				acc[license].attempts += parseInt(row.attemptCount, 10) || 0;
				acc[license].passed += parseInt(row.passCount, 10) || 0;
				acc[license].scoreSum += parseFloat(row.avgScore) || 0;
				acc[license].scoreMonths += 1;
				return acc;
			},
			{
				rn: { attempts: 0, passed: 0, scoreSum: 0, scoreMonths: 0 },
				lpn: { attempts: 0, passed: 0, scoreSum: 0, scoreMonths: 0 },
			},
		);

		return {
			message: 'Student success overview fetched successfully',
			filter: { timeRange, label },
			data: {
				rn: {
					pass_rate: totals.rn.attempts > 0 ? Math.round((totals.rn.passed / totals.rn.attempts) * 100) : 0,
					avg_score:
						totals.rn.scoreMonths > 0 ? Math.round(totals.rn.scoreSum / totals.rn.scoreMonths) : 0,
					attempts: totals.rn.attempts,
				},
				lpn: {
					pass_rate: totals.lpn.attempts > 0 ? Math.round((totals.lpn.passed / totals.lpn.attempts) * 100) : 0,
					avg_score:
						totals.lpn.scoreMonths > 0 ? Math.round(totals.lpn.scoreSum / totals.lpn.scoreMonths) : 0,
					attempts: totals.lpn.attempts,
				},
				chart,
			},
		};
	}

	async getCategoryWeakness(timeRange: string = 'all') {
		const { startDate, label } = this.getDateFilter(timeRange);

		const topicScores = await this.examResultRepository
			.createQueryBuilder('result')
			.leftJoinAndSelect('result.exam', 'exam')
			.leftJoinAndSelect('exam.category', 'category')
			.select('category.category_name', 'categoryName')
			.addSelect('AVG((result.correct_answers * 100.0) / NULLIF(result.total_questions, 0))', 'accuracy')
			.addSelect('COUNT(result.id)', 'attemptCount')
			.where('category.id IS NOT NULL')
			.andWhere(startDate ? 'result.date_taken >= :startDate' : '1=1', startDate ? { startDate } : {})
			.groupBy('category.id')
			.addGroupBy('category.category_name')
			.orderBy('AVG((result.correct_answers * 100.0) / NULLIF(result.total_questions, 0))', 'ASC')
			.limit(10)
			.getRawMany();

		const weakestCategories = topicScores.map((cat) => ({
			category: cat.categoryName || 'Unknown',
			accuracy: Math.round(parseFloat(cat.accuracy) || 0),
			attempts: parseInt(cat.attemptCount, 10) || 0,
		}));

		return {
			message: 'Category weakness analysis fetched successfully',
			filter: { timeRange, label },
			data: {
				weakest_categories: weakestCategories,
				note: 'Prioritize categories below 70% accuracy',
			},
		};
	}

	async getRecentStudentPerformance(timeRange: string = 'all') {
		const { startDate, label } = this.getDateFilter(timeRange);

		const rows = await this.examResultRepository
			.createQueryBuilder('result')
			.leftJoin('result.exam', 'exam')
			.leftJoin('result.user', 'user')
			.leftJoin('user.license_type', 'license')
			.select('exam.title', 'cohortName')
			.addSelect('license.license_name', 'licenseType')
			.addSelect('COUNT(result.id)', 'attemptCount')
			.addSelect('COUNT(DISTINCT result.userId)', 'studentCount')
			.addSelect('AVG(result.score)', 'avgScore')
			.addSelect('AVG((result.correct_answers * 100.0) / NULLIF(result.total_questions, 0))', 'passRate')
			.where(startDate ? 'result.date_taken >= :startDate' : '1=1', startDate ? { startDate } : {})
			.andWhere('exam.id IS NOT NULL')
			.andWhere('license.license_name IN (:...licenses)', { licenses: ['RN', 'LPN'] })
			.groupBy('exam.id')
			.addGroupBy('exam.title')
			.addGroupBy('license.license_name')
			.orderBy('MAX(result.date_taken)', 'DESC')
			.limit(10)
			.getRawMany();

		const recent = rows.map((row) => {
			const passRate = Math.round(parseFloat(row.passRate) || 0);
			return {
				cohort_name: row.cohortName || 'Untitled Cohort',
				type: row.licenseType || 'N/A',
				students: parseInt(row.studentCount, 10) || 0,
				avg_score: Math.round(parseFloat(row.avgScore) || 0),
				pass_rate: passRate,
				status: passRate >= 90 ? 'Completed' : 'In Progress',
				attempts: parseInt(row.attemptCount, 10) || 0,
			};
		});

		return {
			message: 'Recent student performance fetched successfully',
			filter: { timeRange, label },
			data: {
				recent,
			},
		};
	}
}
