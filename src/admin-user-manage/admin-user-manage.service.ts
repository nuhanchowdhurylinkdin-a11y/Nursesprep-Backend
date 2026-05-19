import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, ILike } from 'typeorm';
import { Users } from 'src/users/entities/users.entity';
import { Subscription } from 'src/subscription/entity/subscription.entity';
import { SubscriptionPlan } from 'src/subscription/entity/subscription-plan.entity';
import { SubscriptionType } from 'src/common/enums/subscription-type.enum';
import { PlanInterval } from 'src/common/enums/plan-interval.enum';
import { RefreshToken } from 'src/auth/entity/refresh-token.entity';
import { ExamResult } from 'src/exam/entity/exam-result.entity';
import { Exam } from 'src/exam/entity/exam.entity';
import { PracticeSession } from 'src/practice/entity/practice-session.entity';
import { PracticeMode } from 'src/practice/enums/practice-mode.enum';
import { PracticeSessionStatus } from 'src/practice/enums/practice-session-status.enum';
import { UsersFilterDto } from './dto/users-filter.dto';
import { MailService } from 'src/mail/mail.service';
import { NotificationService } from 'src/notification/notification.service';

@Injectable()
export class AdminUserManageService {
	constructor(
		@InjectRepository(Users)
		private readonly usersRepository: Repository<Users>,
		@InjectRepository(Subscription)
		private readonly subscriptionRepository: Repository<Subscription>,
		@InjectRepository(ExamResult)
		private readonly examResultRepository: Repository<ExamResult>,
		@InjectRepository(Exam)
		private readonly examRepository: Repository<Exam>,
		@InjectRepository(PracticeSession)
		private readonly practiceSessionRepository: Repository<PracticeSession>,
		@InjectRepository(RefreshToken)
		private readonly refreshTokenRepository: Repository<RefreshToken>,
		@InjectRepository(SubscriptionPlan)
		private readonly subscriptionPlanRepository: Repository<SubscriptionPlan>,
		private readonly mailService: MailService,
		private readonly notificationService: NotificationService,
	) {}

	async getAllUsers(filter: UsersFilterDto) {
		const { search, license, subscription, plan, platform, page = 1, limit = 5 } = filter;

		const whereConditions: any = { role: 'student' };

		if (search) {
			whereConditions.fullName = ILike(`%${search}%`);
		}

		if (license && license !== 'All') {
			whereConditions.license_type = { license_name: license };
		}

		if (platform && platform !== 'All') {
			whereConditions.platform = platform;
		}

		// Fetch ALL matching users first (no pagination yet — needed for subscription/plan filters)
		const [allUsers, total] = await this.usersRepository.findAndCount({
			where: whereConditions,
			order: { created_at: 'DESC' },
		});

		let usersWithStatus = await Promise.all(
			allUsers.map(async (user) => {
				const sub = await this.subscriptionRepository.findOne({
					where: { user: { id: user.id } },
					relations: ['plan'],
					order: { created_at: 'DESC' },
				});

				let subscription_status = 'No Subscription';
				if (sub) {
					if (sub.expiry_date > new Date()) {
						subscription_status = sub.status === SubscriptionType.ACTIVE ? 'Active Premium' : 'Trial';
					} else {
						subscription_status = 'Expired';
					}
				}

				return {
					id: user.id,
					fullName: user.fullName,
					email: user.email,
					avatar_url: user.avatar_url,
					license_type: user.license_type?.license_name || 'N/A',
					subscription_status,
					plan_name: sub?.plan?.name || 'N/A',
					platform: user.platform || 'web',
					lastActive: user.lastActive,
				};
			}),
		);

		// Apply subscription & plan filters BEFORE pagination
		if (subscription && subscription !== 'All') {
			usersWithStatus = usersWithStatus.filter((u) => u.subscription_status === subscription);
		}

		if (plan && plan !== 'All') {
			usersWithStatus = usersWithStatus.filter((u) => u.plan_name === plan);
		}

		const filteredTotal = usersWithStatus.length;
		const totalPages = Math.ceil(filteredTotal / limit);
		const skip = (page - 1) * limit;
		const paginatedData = usersWithStatus.slice(skip, skip + limit);

		return {
			message: 'Users fetched successfully',
			data: {
				current_page: page,
				per_page: limit,
				total_items: filteredTotal,
				total_pages: totalPages,
				data: paginatedData,
			},
		};
	}

	async getUserProfile(userId: string) {
		const user = await this.usersRepository.findOne({
			where: { id: userId, role: 'student' },
		});

		if (!user) {
			return {
				message: 'User not found',
				data: null,
			};
		}

		const subscription = await this.subscriptionRepository.findOne({
			where: { user: { id: userId } },
			order: { created_at: 'DESC' },
		});

		let payment_status: any = {
			last_payment: 'N/A',
			last_payment_date: 'N/A',
			next_billing_date: 'N/A',
			payment_method: 'N/A',
		};

		if (subscription) {
			payment_status = {
				last_payment: `$${subscription.amount}`,
				last_payment_date: subscription.created_at.toLocaleDateString('en-US', {
					year: 'numeric',
					month: 'short',
					day: 'numeric',
				}),
				next_billing_date: subscription.expiry_date.toLocaleDateString('en-US', {
					year: 'numeric',
					month: 'short',
					day: 'numeric',
				}),
				payment_method: 'Visa ending in •••• 4242',
			};
		}

		const account_details = {
			license_type: user.license_type?.license_name || 'N/A',
			platform: user.platform || 'web',
			subscription_status: subscription
				? subscription.expiry_date > new Date()
					? subscription.status === SubscriptionType.ACTIVE
						? 'Active Premium'
						: 'Trial'
					: 'Expired'
				: 'No Subscription',
		};

		return {
			message: 'User profile fetched successfully',
			data: {
				id: user.id,
				fullName: user.fullName,
				email: user.email,
				avatar_url: user.avatar_url,
				member_since: user.created_at.toLocaleDateString('en-US', {
					year: 'numeric',
					month: 'short',
					day: 'numeric',
				}),
				account_details,
				payment_status,
			},
		};
	}

	async getUserExamHistory(userId: string) {
		const user = await this.usersRepository.findOne({
			where: { id: userId, role: 'student' },
		});

		if (!user) {
			return {
				message: 'User not found',
				data: null,
			};
		}

		const sessions = await this.practiceSessionRepository.find({
			where: {
				user: { id: userId },
				mode: PracticeMode.EXAM,
			}, 
			relations: ['exam'],
			order: { created_at: 'DESC' },
		});

		const data = sessions.map((session) => ({
			exam_name: session.exam?.title || 'Unknown Exam',
			date_taken: (session.submitted_at ?? session.created_at).toLocaleDateString('en-US', {
				year: 'numeric',
				month: 'short',
				day: 'numeric',
			}),
			score: `${session.score_percentage}%`,
			result: session.passed === true ? 'Pass' : session.passed === false ? 'Fail' : 'In Progress',
			status: session.status,
			total_questions: session.total_questions,
			correct_answers: session.correct_count,
		}));

		return {
			message: 'Exam history fetched successfully',
			data,
		};
	}

	async getOverallPassRate() {
		const totalAttempts = await this.practiceSessionRepository.count({
			where: {
				mode: PracticeMode.EXAM,
				status: PracticeSessionStatus.COMPLETED,
			},
		});

		const passedAttempts = await this.practiceSessionRepository.count({
			where: {
				mode: PracticeMode.EXAM,
				status: PracticeSessionStatus.COMPLETED,
				passed: true,
			},
		});

		const failedAttempts = totalAttempts - passedAttempts;
		const passRate = totalAttempts > 0
			? Math.round((passedAttempts / totalAttempts) * 10000) / 100
			: 0;

		return {
			message: 'Overall pass rate fetched successfully',
			data: {
				total_attempts: totalAttempts,
				passed_attempts: passedAttempts,
				failed_attempts: failedAttempts,
				pass_rate: `${passRate}%`,
			},
		};
	}

	async disableUserAccount(userId: string) {
		const user = await this.usersRepository.findOne({
			where: { id: userId, role: 'student' },
		});

		if (!user) {
			throw new NotFoundException('User not found');
		}

		// Deactivate all subscriptions
		await this.subscriptionRepository.update(
			{ user: { id: userId }, is_active: true },
			{ is_active: false, status: SubscriptionType.DISABLED },
		);

		// Revoke all refresh tokens
		await this.refreshTokenRepository.delete({ user: { id: userId } });

		// Soft-delete the user
		await this.usersRepository.softDelete({ id: userId });

		this.notificationService.sendToAdmins({
			title: 'User Account Disabled',
			body: `Admin disabled account of ${user.fullName || user.email}`,
			type: 'user_disabled',
			data: { userId: user.id, email: user.email },
		});

		return {
			message: 'User account disabled successfully',
			success: true,
		};
	}

	async getDeletedUsers(page: number, limit: number, search?: string) {
		const qb = this.usersRepository
			.createQueryBuilder('user')
			.withDeleted()
			.where('user.deleted_at IS NOT NULL')
			.select([
				'user.id', 'user.fullName', 'user.email',
				'user.avatar_url', 'user.role', 'user.deleted_at', 'user.created_at',
			]);

		if (search) {
			qb.andWhere(
				'(user.fullName ILIKE :search OR user.email ILIKE :search)',
				{ search: `%${search}%` },
			);
		}

		qb.orderBy('user.deleted_at', 'DESC');

		const [users, total] = await qb
			.skip((page - 1) * limit)
			.take(limit)
			.getManyAndCount();

		return {
			message: 'Deleted users fetched',
			data: users,
			pagination: {
				page,
				limit,
				total,
				total_pages: Math.ceil(total / limit),
			},
		};
	}

	async restoreUserAccount(userId: string) {
		// Find the soft-deleted user
		const user = await this.usersRepository.findOne({
			where: { id: userId },
			withDeleted: true,
		});

		if (!user) {
			throw new NotFoundException('User not found');
		}

		if (!user.deleted_at) {
			return { message: 'User account is already active', success: false };
		}

		// Check if another active account exists with the same email
		const existingUser = await this.usersRepository.findOne({
			where: { email: user.email },
		});

		if (existingUser) {
			throw new BadRequestException(
				`Another active account already exists with the email "${user.email}". The user must delete or change the email on their current account before restoring this one.`,
			);
		}

		// Restore the user (clear deleted_at)
		await this.usersRepository.restore({ id: userId });

		// Give them a free plan so they can log in
		const freePlan = await this.subscriptionPlanRepository.findOne({
			where: { plan_type: PlanInterval.FREE },
		});

		if (freePlan) {
			const expiryDate = new Date();
			expiryDate.setDate(expiryDate.getDate() + freePlan.duration_days);

			const freeSub = this.subscriptionRepository.create({
				user: { id: userId } as any,
				plan: freePlan,
				status: SubscriptionType.TRIALING,
				amount: 0,
				start_date: new Date(),
				expiry_date: expiryDate,
				is_active: true,
			});
			await this.subscriptionRepository.save(freeSub);
		}

		this.notificationService.sendToUser({
			userId,
			fcmToken: user.fcm_token,
			title: 'Account Restored',
			body: 'Your account has been restored. You can now log in and continue using NursePrep.',
			type: 'account_restored',
			data: { userId },
		});

		return {
			message: 'User account restored successfully. User has been assigned a free plan and can now log in.',
			success: true,
		};
	}
}
