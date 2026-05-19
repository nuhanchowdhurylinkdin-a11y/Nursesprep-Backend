import { BadRequestException, ConflictException, forwardRef, Inject, Injectable, InternalServerErrorException, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { SubscriptionPlan } from './entity/subscription-plan.entity';
import { In, LessThan, Not, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { CreateSubscriptionPlanDto } from './dto/create-subscription-plan.dto';
import { UpdateSubscriptionPlanDto } from './dto/update-subscription-plan.dto';
import { Subscription } from './entity/subscription.entity';
import { SubscriptionType } from 'src/common/enums/subscription-type.enum';
import { PlanInterval } from 'src/common/enums/plan-interval.enum';
import { RefreshToken } from 'src/auth/entity/refresh-token.entity';
import { Users } from 'src/users/entities/users.entity';
import { MailService } from 'src/mail/mail.service';
import { EmailTemplatesService } from 'src/admin-settings/email-templates/email-templates.service';
import { ConfigService } from '@nestjs/config';
import { Stripe } from 'stripe';
import { RefundService } from 'src/refund/refund.service';
import { Cron } from '@nestjs/schedule';
import { NotificationService } from 'src/notification/notification.service';

// This service handles the business logic for subscription-related operations.
@Injectable()
export class SubscriptionService implements OnModuleInit, OnModuleDestroy {
    private trialReminderInterval: NodeJS.Timeout | null = null;
    private readonly sentTrialReminderKeys = new Set<string>();
    private stripe: Stripe;

    constructor(
        private readonly configService: ConfigService,
        @InjectRepository(SubscriptionPlan)
        private readonly subscriptionPlanRepository: Repository<SubscriptionPlan>, // Repository for interacting with the SubscriptionPlan entity.
        @InjectRepository(Subscription)
        private readonly subscriptionRepository: Repository<Subscription>, // Repository for interacting with the Subscription entity.
        @InjectRepository(Users)
        private readonly usersRepository: Repository<Users>, // Repository for interacting with the Users entity.
        @InjectRepository(RefreshToken)
        private readonly refreshTokenRepository: Repository<RefreshToken>, // Repository for interacting with the RefreshToken entity.
        @Inject(forwardRef(() => RefundService))
        private readonly refundService: RefundService,
        private readonly mailService: MailService,
        private readonly emailTemplatesService: EmailTemplatesService,
        private readonly notificationService: NotificationService,
    ) {
        this.stripe = new Stripe(this.configService.get('stripe.secretKey')!, {
            apiVersion: '2025-01-27.acacia' as any,
        });
    }

    onModuleInit() {
        this.sendTrialEndingReminders().catch((error) =>
            console.error('Initial trial reminder check failed:', error),
        );

        this.trialReminderInterval = setInterval(() => {
            this.sendTrialEndingReminders().catch((error) =>
                console.error('Scheduled trial reminder check failed:', error),
            );
        }, 60 * 60 * 1000);
    }

    onModuleDestroy() {
        if (this.trialReminderInterval) {
            clearInterval(this.trialReminderInterval);
            this.trialReminderInterval = null;
        }
    }

    async createPaymentIntent(userId: string, planId: string) {
        const plan = await this.subscriptionPlanRepository.findOneBy({ id: planId });
        if (!plan) throw new NotFoundException('Plan not found');

        const paymentIntent = await this.stripe.paymentIntents.create({
            amount: Math.round(plan.price * 100), // Convert to cents for Stripe
            currency: 'usd',
            metadata: { userId, planId },
            automatic_payment_methods: { enabled: true },
        });

        return {
            paymentIntentId: paymentIntent.id,
            clientSecret: paymentIntent.client_secret,
            amount: plan.price,
            currency: 'usd'
        };
    }

    async createCheckoutSession(userId: string, planId: string) {
        const plan = await this.subscriptionPlanRepository.findOneBy({ id: planId });
        if (!plan) throw new NotFoundException('Plan not found');

        const user = await this.usersRepository.findOneBy({ id: userId });
        if (!user) throw new NotFoundException('User not found');

        const frontendUrl = this.configService.get<string>('FRONTEND_URL') || 'http://localhost:3000';

        const session = await this.stripe.checkout.sessions.create({
            mode: 'payment',
            customer_email: user.email,
            line_items: [
                {
                    price_data: {
                        currency: 'usd',
                        product_data: {
                            name: plan.name,
                            description: plan.description || undefined,
                        },
                        unit_amount: Math.round(plan.price * 100),
                    },
                    quantity: 1,
                },
            ],
            metadata: { userId, planId },
            payment_intent_data: {
                metadata: { userId, planId },
            },
            success_url: `${frontendUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${frontendUrl}/payment/cancel`,
        });

        return {
            checkout_url: session.url,
            session_id: session.id,
            amount: plan.price,
            currency: 'usd',
        };
    }

    async handleWebhook(rawBody: Buffer, sig: string) {
        const endpointSecret = this.configService.get<string>('stripe.webhookSecret');
        let event: Stripe.Event;

        try {
            event = this.stripe.webhooks.constructEvent(rawBody, sig, endpointSecret!);
        } catch (err: any) {
            console.error(`Webhook Error: ${err.message}`);
            throw new BadRequestException(`Webhook Error: ${err.message}`);
        }

        switch (event.type) {

            // ── SUCCESS: activate subscription ──────────────────────────────
            case 'payment_intent.succeeded': {
                const pi = event.data.object as Stripe.PaymentIntent;
                const { userId, planId, failedPaymentId } = pi.metadata;

                if (userId && planId) {
                    await this.updateUserSubscription(userId, planId, pi.id);
                    const user = await this.usersRepository.findOneBy({ id: userId });
                    const plan = await this.subscriptionPlanRepository.findOneBy({ id: planId });
                    this.notificationService.sendToAdmins({
                        title: 'New Payment Received',
                        body: `${user?.email || 'A user'} purchased ${plan?.name || 'a plan'} — $${(pi.amount / 100).toFixed(2)}`,
                        type: 'payment_success',
                        data: { userId, planId, amount: String(pi.amount / 100) },
                    });
                    if (user) {
                        this.notificationService.sendToUser({
                            userId: user.id,
                            fcmToken: user.fcm_token,
                            title: 'Payment Successful',
                            body: `Your ${plan?.name || 'subscription'} is now active. Happy studying!`,
                            type: 'payment_success',
                            data: { planId, amount: String(pi.amount / 100) },
                        });
                    }
                }

                if (failedPaymentId) {
                    await this.refundService.resolveFailedPayment(failedPaymentId);
                }
                break;
            }

            // ── FAILED: record in failed_payments table ──────────────────────
            case 'payment_intent.payment_failed': {
                const pi = event.data.object as Stripe.PaymentIntent;
                const { userId, planId } = pi.metadata;

                const errorType = pi.last_payment_error?.decline_code
                    || pi.last_payment_error?.code
                    || pi.last_payment_error?.message
                    || 'Payment Failed';

                if (userId) {
                    await this.refundService.recordFailedPayment({
                        userId,
                        amount: pi.amount / 100,
                        errorType: this.formatStripeError(errorType),
                        stripePaymentIntentId: pi.id,
                    });
                    const user = await this.usersRepository.findOneBy({ id: userId });
                    this.notificationService.sendToAdmins({
                        title: 'Payment Failed',
                        body: `Payment of $${(pi.amount / 100).toFixed(2)} failed for ${user?.email || 'a user'} — ${this.formatStripeError(errorType)}`,
                        type: 'payment_failed',
                        data: { userId, amount: String(pi.amount / 100), error: this.formatStripeError(errorType) },
                    });
                    if (user) {
                        this.notificationService.sendToUser({
                            userId: user.id,
                            fcmToken: user.fcm_token,
                            title: 'Payment Failed',
                            body: `Your payment of $${(pi.amount / 100).toFixed(2)} could not be processed. Please update your payment method.`,
                            type: 'payment_failed',
                            data: { amount: String(pi.amount / 100), error: this.formatStripeError(errorType) },
                        });
                    }
                }
                break;
            }

            // ── CHARGE FAILED (catches card errors like insufficient funds) ──
            case 'charge.failed': {
                const charge = event.data.object as Stripe.Charge;
                const pi = charge.payment_intent as string;

                if (pi) {
                    const paymentIntent = await this.stripe.paymentIntents.retrieve(pi);
                    const { userId } = paymentIntent.metadata;

                    const errorType = charge.failure_code
                        || charge.failure_message
                        || 'Charge Failed';

                    if (userId) {
                        await this.refundService.recordFailedPayment({
                            userId,
                            amount: charge.amount / 100,
                            errorType: this.formatStripeError(errorType),
                            stripePaymentIntentId: pi,
                        });
                        const user = await this.usersRepository.findOneBy({ id: userId });
                        this.notificationService.sendToAdmins({
                            title: 'Charge Failed',
                            body: `Charge of $${(charge.amount / 100).toFixed(2)} declined for ${user?.email || 'a user'} — ${this.formatStripeError(errorType)}`,
                            type: 'charge_failed',
                            data: { userId, amount: String(charge.amount / 100), error: this.formatStripeError(errorType) },
                        });
                        if (user) {
                            this.notificationService.sendToUser({
                                userId: user.id,
                                fcmToken: user.fcm_token,
                                title: 'Payment Declined',
                                body: `Your payment of $${(charge.amount / 100).toFixed(2)} was declined. Please update your payment method.`,
                                type: 'charge_failed',
                                data: { amount: String(charge.amount / 100), error: this.formatStripeError(errorType) },
                            });
                        }
                    }
                }
                break;
            }
        }

        return { status: 'success' };
    }

    private formatStripeError(code: string): string {
        const map: Record<string, string> = {
            insufficient_funds: 'Insufficient Funds',
            card_declined: 'Card Declined',
            expired_card: 'Expired Card',
            incorrect_cvc: 'Incorrect CVC',
            incorrect_number: 'Incorrect Card Number',
            invalid_expiry_month: 'Invalid Expiry Date',
            invalid_expiry_year: 'Invalid Expiry Date',
            processing_error: 'Processing Error',
            stolen_card: 'Card Declined',
            lost_card: 'Card Declined',
            do_not_honor: 'Card Declined',
            payment_method_not_found: 'Payment Method Error',
            authentication_required: 'Authentication Required',
        };
        return map[code] || code.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    }

    // Creates a new subscription plan.
    async createPlan(createDto: CreateSubscriptionPlanDto): Promise<SubscriptionPlan> {
        try {
            const stripeProduct = await this.stripe.products.create({
                name: createDto.name,
                description: createDto.description,
                metadata: { plan_type: createDto.plan_type }
            });

            const priceOptions: Stripe.PriceCreateParams = {
                product: stripeProduct.id,
                unit_amount: Math.round(createDto.price * 100), // cents
                currency: 'usd',
            };

            if (createDto.plan_type !== PlanInterval.LIFETIME &&
                createDto.plan_type !== PlanInterval.FREE &&
                createDto.plan_type !== PlanInterval.TRIAL) {

                priceOptions.recurring = {
                    interval: this.mapPlanIntervalToStripe(createDto.plan_type),
                };
            }

            const stripePrice = await this.stripe.prices.create(priceOptions);

            const newPlan = this.subscriptionPlanRepository.create({
                ...createDto,
                stripe_price_id: stripePrice.id,
            });

            return await this.subscriptionPlanRepository.save(newPlan);

        } catch (error: any) {
            console.error('Stripe Plan Creation Error:', error);
            throw new InternalServerErrorException('Failed to create plan on Stripe or Database');
        }
    }

    private mapPlanIntervalToStripe(interval: PlanInterval): 'day' | 'week' | 'month' | 'year' {
        switch (interval) {
            case PlanInterval.WEEKLY:
                return 'week';
            case PlanInterval.QUARTERLY:
                return 'month';
            case PlanInterval.SEMI_ANNUAL:
                return 'month';
            case PlanInterval.ANNUAL:
                return 'year';
            default:
                return 'month';
        }
    }

    // Retrieves all subscription plans, ordered by creation date (newest first).
    async findAllPlans(): Promise<SubscriptionPlan[]> {
        return await this.subscriptionPlanRepository.find({
            order: { created_at: 'DESC' } // Orders plans by creation date in descending order.
        });
    }

    async updatePlan(id: string, updateDto: UpdateSubscriptionPlanDto): Promise<SubscriptionPlan> {
        const plan = await this.subscriptionPlanRepository.findOneBy({ id });
        if (!plan) throw new NotFoundException('Subscription plan not found');

        // Update Stripe product/price if price or name changed
        if (updateDto.price !== undefined || updateDto.name !== undefined) {
            try {
                // Update product name in Stripe if changed
                if (updateDto.name && plan.stripe_price_id) {
                    const stripePrice = await this.stripe.prices.retrieve(plan.stripe_price_id);
                    if (stripePrice.product) {
                        await this.stripe.products.update(stripePrice.product as string, {
                            name: updateDto.name,
                        });
                    }
                }

                // Create a new Stripe price if price changed (Stripe prices are immutable)
                if (updateDto.price !== undefined && updateDto.price !== plan.price) {
                    const currentPlanType = updateDto.plan_type || plan.plan_type;

                    if (plan.stripe_price_id) {
                        // Archive old price
                        await this.stripe.prices.update(plan.stripe_price_id, { active: false });

                        const stripePrice = await this.stripe.prices.retrieve(plan.stripe_price_id);
                        const priceOptions: Stripe.PriceCreateParams = {
                            product: stripePrice.product as string,
                            unit_amount: Math.round(updateDto.price * 100),
                            currency: 'usd',
                        };

                        if (currentPlanType !== PlanInterval.LIFETIME &&
                            currentPlanType !== PlanInterval.FREE &&
                            currentPlanType !== PlanInterval.TRIAL) {
                            priceOptions.recurring = {
                                interval: this.mapPlanIntervalToStripe(currentPlanType),
                            };
                        }

                        const newStripePrice = await this.stripe.prices.create(priceOptions);
                        plan.stripe_price_id = newStripePrice.id;
                    }
                }
            } catch (error: any) {
                console.error('Stripe update error:', error.message);
                // Continue with DB update even if Stripe fails
            }
        }

        // Apply updates
        if (updateDto.name !== undefined) plan.name = updateDto.name;
        if (updateDto.price !== undefined) plan.price = updateDto.price;
        if (updateDto.plan_type !== undefined) plan.plan_type = updateDto.plan_type;
        if (updateDto.duration_days !== undefined) plan.duration_days = updateDto.duration_days;
        if (updateDto.unlimited_practice_questions !== undefined) plan.unlimited_practice_questions = updateDto.unlimited_practice_questions;
        if (updateDto.mock_exams_simulator !== undefined) plan.mock_exams_simulator = updateDto.mock_exams_simulator;
        if (updateDto.full_study_library_access !== undefined) plan.full_study_library_access = updateDto.full_study_library_access;
        if (updateDto.performance_analytics !== undefined) plan.performance_analytics = updateDto.performance_analytics;
        if (updateDto.description !== undefined) plan.description = updateDto.description;
        if (updateDto.discount_badge_text !== undefined) plan.discount_badge_text = updateDto.discount_badge_text;
        if (updateDto.is_active !== undefined) plan.is_active = updateDto.is_active;

        return await this.subscriptionPlanRepository.save(plan);
    }

    // Archive (soft-delete) a subscription plan
    async archivePlan(id: string) {
        const plan = await this.subscriptionPlanRepository.findOneBy({ id });
        if (!plan) throw new NotFoundException('Subscription plan not found');

        if (!plan.is_active) {
            throw new BadRequestException('This plan is already archived');
        }

        plan.is_active = false;
        await this.subscriptionPlanRepository.save(plan);

        // Count users still on this plan
        const activeUsersCount = await this.subscriptionRepository.count({
            where: {
                plan: { id },
                is_active: true,
                status: SubscriptionType.ACTIVE,
            },
        });

        return {
            message: 'Subscription plan archived successfully',
            plan_name: plan.name,
            active_users_remaining: activeUsersCount,
            note: activeUsersCount > 0
                ? `${activeUsersCount} user(s) still have active subscriptions on this plan. The plan will be permanently deleted once all subscriptions expire.`
                : 'No active users on this plan. It will be permanently deleted at the next scheduled cleanup (3:00 AM).',
        };
    }

    // List all archived plans
    async findArchivedPlans() {
        const plans = await this.subscriptionPlanRepository.find({
            where: { is_active: false },
            order: { updated_at: 'DESC' },
        });

        const plansWithUsers = await Promise.all(
            plans.map(async (plan) => {
                const activeUsersCount = await this.subscriptionRepository.count({
                    where: {
                        plan: { id: plan.id },
                        is_active: true,
                        status: SubscriptionType.ACTIVE,
                    },
                });
                return { ...plan, active_users_remaining: activeUsersCount };
            }),
        );

        return plansWithUsers;
    }

    // Restore an archived plan
    async restorePlan(id: string) {
        const plan = await this.subscriptionPlanRepository.findOneBy({ id });
        if (!plan) throw new NotFoundException('Subscription plan not found');
        if (plan.is_active) throw new BadRequestException('This plan is already active');

        plan.is_active = true;
        await this.subscriptionPlanRepository.save(plan);

        return { message: 'Subscription plan restored successfully', data: plan };
    }

    // Cron job: runs every day at 3:00 AM
    // 1. Mark expired subscriptions as inactive
    // 2. Clean up archived plans with zero active users
    @Cron('0 3 * * *')
    async nightlySubscriptionCleanup() {
        console.log('[Cron] Running nightly subscription cleanup...');

        // ── Step 1: Expire subscriptions that passed their expiry_date ──
        const now = new Date();

        const expiredSubs = await this.subscriptionRepository.find({
            where: {
                is_active: true,
                expiry_date: LessThan(now),
            },
            relations: ['user', 'plan'],
        });

        let migratedCount = 0;
        if (expiredSubs.length > 0) {
            const freePlan = await this.subscriptionPlanRepository.findOne({
                where: { plan_type: PlanInterval.FREE },
            });

            for (const sub of expiredSubs) {
                sub.is_active = false;
                sub.status = SubscriptionType.EXPIRED;

                if (sub.user) {
                    this.notificationService.sendToUser({
                        userId: sub.user.id,
                        fcmToken: sub.user.fcm_token,
                        title: 'Subscription Expired',
                        body: `Your ${sub.plan?.name || 'subscription'} has expired. Renew to continue accessing premium features.`,
                        type: 'subscription_expired',
                        data: { planName: sub.plan?.name || '' },
                    });
                }
            }
            await this.subscriptionRepository.save(expiredSubs);

            // Migrate expired users to free plan (so they can still log in)
            if (freePlan) {
                for (const sub of expiredSubs) {
                    // Check if user already has an active subscription (e.g. they upgraded before expiry)
                    const hasActiveSub = await this.subscriptionRepository.count({
                        where: { user: { id: sub.user?.id }, is_active: true },
                    });

                    if (hasActiveSub === 0 && sub.user) {
                        const expiryDate = new Date();
                        expiryDate.setDate(expiryDate.getDate() + freePlan.duration_days);

                        const freeSub = this.subscriptionRepository.create({
                            user: sub.user,
                            plan: freePlan,
                            status: SubscriptionType.TRIALING,
                            amount: 0,
                            start_date: new Date(),
                            expiry_date: expiryDate,
                            is_active: true,
                        });
                        await this.subscriptionRepository.save(freeSub);
                        migratedCount++;
                    }
                }
            } else {
                console.error('[Cron] WARNING: Free plan not found! Expired users will be locked out.');
            }

            console.log(`[Cron] Expired ${expiredSubs.length} subscription(s), migrated ${migratedCount} user(s) to free plan:`);
            for (const sub of expiredSubs) {
                console.log(`  - User: ${sub.user?.email || sub.user?.id} | Plan: ${sub.plan?.name} | Expired: ${sub.expiry_date}`);
            }
        } else {
            console.log('[Cron] No expired subscriptions found.');
        }

        // ── Step 2: Delete archived plans with zero active users ──
        const archivedPlans = await this.subscriptionPlanRepository.find({
            where: { is_active: false },
        });

        let deletedCount = 0;

        for (const plan of archivedPlans) {
            const activeUsersCount = await this.subscriptionRepository.count({
                where: {
                    plan: { id: plan.id },
                    is_active: true,
                },
            });

            if (activeUsersCount === 0) {
                if (plan.stripe_price_id) {
                    try {
                        await this.stripe.prices.update(plan.stripe_price_id, { active: false });
                    } catch (err: any) {
                        console.error(`[Cron] Failed to archive Stripe price for plan ${plan.name}:`, err.message);
                    }
                }

                await this.subscriptionPlanRepository.remove(plan);
                console.log(`[Cron] Deleted archived plan: ${plan.name} (${plan.id})`);
                deletedCount++;
            } else {
                console.log(`[Cron] Skipped plan: ${plan.name} — ${activeUsersCount} active user(s) remaining`);
            }
        }

        console.log(`[Cron] Cleanup complete. Expired: ${expiredSubs.length} subscription(s), Deleted: ${deletedCount} archived plan(s).`);

        if (expiredSubs.length > 0 || deletedCount > 0) {
            this.notificationService.sendToAdmins({
                title: 'Nightly Cleanup Summary',
                body: `Expired: ${expiredSubs.length} subscription(s), Migrated to free: ${migratedCount}, Deleted plans: ${deletedCount}`,
                type: 'cron_summary',
                data: {
                    expired: String(expiredSubs.length),
                    deleted_plans: String(deletedCount),
                },
            });
        }
    }

    // Retrieves all active subscription plans, ordered by price (lowest first).
    async findAllActivePlans(): Promise<SubscriptionPlan[]> {
        return await this.subscriptionPlanRepository.find({
            where: { is_active: true }, // Filters only active plans.
            order: { price: 'ASC' } // Orders plans by price in ascending order.
        });
    }


    /**
 * Retrieves all paid and active subscriptions.
 * Excludes FREE and TRIAL plans.
 */
    async findAllActualActiveSubscriptions(): Promise<Subscription[]> {
        return await this.subscriptionPlanRepository.manager
            .getRepository(Subscription)
            .find({
                where: {
                    is_active: true,
                    status: SubscriptionType.ACTIVE,
                    plan: {
                        plan_type: Not(In([PlanInterval.FREE, PlanInterval.TRIAL]))
                    }
                },
                relations: ['user', 'plan'],
                order: { created_at: 'DESC' }
            });
    }


    async getActualActiveSubscriptionsCount(): Promise<any> {
        const subscriptionCount = await this.subscriptionPlanRepository.manager
            .getRepository(Subscription)
            .count({
                where: {
                    is_active: true,
                    status: SubscriptionType.ACTIVE,
                    plan: {
                        plan_type: Not(In([PlanInterval.FREE, PlanInterval.TRIAL]))
                    }
                }
            });

        return {
            count: subscriptionCount
        }
    }

    async findAllFreeAndTrialSubscriptions(): Promise<Subscription[]> {
        return await this.subscriptionPlanRepository.manager
            .getRepository(Subscription)
            .find({
                where: {
                    is_active: true,
                    plan: {
                        plan_type: In([PlanInterval.FREE, PlanInterval.TRIAL])
                    }
                },
                relations: ['user', 'plan'],
                order: { created_at: 'DESC' }
            });
    }

    async countFreeAndTrialSubscriptions(): Promise<number> {
        return await this.subscriptionPlanRepository.manager
            .getRepository(Subscription)
            .count({
                where: {
                    is_active: true,
                    plan: {
                        plan_type: In([PlanInterval.FREE, PlanInterval.TRIAL])
                    }
                }
            });
    }

    /**
 * Calculates the total revenue for the current month.
 */
    async getCurrentMonthRevenue(): Promise<number> {
        const now = new Date();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

        const result = await this.subscriptionPlanRepository.manager
            .getRepository(Subscription)
            .createQueryBuilder('sub')
            .select('SUM(sub.amount)', 'total')
            .where('sub.status = :status', { status: SubscriptionType.ACTIVE })
            .andWhere('sub.created_at BETWEEN :start AND :end', {
                start: startOfMonth,
                end: endOfMonth,
            })
            .getRawOne();

        return parseFloat(result.total) || 0;
    }

    async getRevenueOverTime(range: string) {
        const now = new Date();
        let startDate: Date;
        let groupByFormat: string;


        switch (range) {
            case 'today':
                startDate = new Date(now.setHours(0, 0, 0, 0));
                groupByFormat = 'HH24:00';
                break;
            case '1week':
                startDate = new Date(now.setDate(now.getDate() - 7));
                groupByFormat = 'YYYY-MM-DD';
                break;
            case '15days':
                startDate = new Date(now.setDate(now.getDate() - 15));
                groupByFormat = 'YYYY-MM-DD';
                break;
            case '1month':
                startDate = new Date(now.setMonth(now.getMonth() - 1));
                groupByFormat = 'YYYY-MM-DD';
                break;
            case '6months':
                startDate = new Date(now.setMonth(now.getMonth() - 6));
                groupByFormat = 'YYYY-MM';
                break;
            case '1year':
                startDate = new Date(now.setFullYear(now.getFullYear() - 1));
                groupByFormat = 'YYYY-MM';
                break;
            case 'all':
            default:
                startDate = new Date(0);
                groupByFormat = 'YYYY-MM';
                break;
        }

        const query = this.subscriptionPlanRepository.manager
            .getRepository(Subscription)
            .createQueryBuilder('sub')
            .select(`TO_CHAR(sub.created_at, '${groupByFormat}')`, 'label')
            .addSelect('SUM(sub.amount)', 'revenue')
            .where('sub.status = :status', { status: SubscriptionType.ACTIVE })
            .andWhere('sub.created_at >= :startDate', { startDate })
            .groupBy('label')
            .orderBy('label', 'ASC');

        const rawData = await query.getRawMany();

        return rawData.map(item => ({
            label: item.label,
            revenue: parseFloat(item.revenue) || 0
        }));
    }


    /**
 * Updates a user's subscription to a new plan.
 * @param userId - ID of the user
 * @param planId - ID of the new Subscription Plan
 */
    async updateUserSubscription(userId: string, planId: string, paymentIntentId?: string) {
        const [user, newPlan] = await Promise.all([
            this.usersRepository.findOne({
                where: { id: userId },
                relations: ['subscriptions']
            }),
            this.subscriptionPlanRepository.findOneBy({ id: planId })
        ]);

        if (!user) throw new NotFoundException('User not found');
        if (!newPlan) throw new NotFoundException('Selected subscription plan not found');

        await this.subscriptionRepository.update(
            { user: { id: userId }, is_active: true },
            { is_active: false, status: SubscriptionType.EXPIRED }
        );

        const startDate = new Date();
        const expiryDate = new Date();
        expiryDate.setDate(startDate.getDate() + newPlan.duration_days);

        const newSubscription = this.subscriptionRepository.create({
            user: user,
            plan: newPlan,
            status: SubscriptionType.ACTIVE,
            amount: newPlan.price,
            start_date: startDate,
            expiry_date: expiryDate,
            is_active: true,
        });

        try {
            const savedSub = await this.subscriptionRepository.save(newSubscription);

            await this.refreshTokenRepository.delete({ user: { id: userId } });

            return {
                message: `Subscription updated to ${newPlan.name} successfully!`,
                data: savedSub
            };
        } catch (error) {
            console.error('Subscription Update Error:', error);

            await this.sendPaymentFailedEmail({
                userEmail: user.email,
                userName: user.fullName || 'User',
                subscriptionPlan: newPlan.name,
                amount: String(newPlan.price),
            });

            throw new BadRequestException('Failed to update subscription. Please try again.');
        }
    }

    private async sendPaymentFailedEmail(params: {
        userEmail: string;
        userName: string;
        subscriptionPlan: string;
        amount: string;
    }) {
        try {
            const email = await this.emailTemplatesService.renderTemplate('payment-failed-email', {
                user_name: params.userName,
                user_email: params.userEmail,
                subscription_plan: params.subscriptionPlan,
                amount: params.amount,
            });

            await this.mailService.sendEmail({
                to: params.userEmail,
                subject: email.subject,
                html: email.html,
                text: email.text,
            });
        } catch (error) {
            console.error('Payment failed email send error:', error);
        }
    }

    private async sendTrialEndingReminders() {
        const now = new Date();
        const lowerBound = new Date(now.getTime() + 47 * 60 * 60 * 1000);
        const upperBound = new Date(now.getTime() + 49 * 60 * 60 * 1000);

        const targetSubscriptions = await this.subscriptionRepository
            .createQueryBuilder('sub')
            .leftJoinAndSelect('sub.user', 'user')
            .leftJoinAndSelect('sub.plan', 'plan')
            .where('sub.is_active = :active', { active: true })
            .andWhere('sub.status IN (:...statuses)', {
                statuses: [SubscriptionType.ACTIVE, SubscriptionType.TRIALING],
            })
            .andWhere('sub.expiry_date BETWEEN :lowerBound AND :upperBound', {
                lowerBound,
                upperBound,
            })
            .getMany();

        for (const subscription of targetSubscriptions) {
            if (!subscription.user?.email) {
                continue;
            }

            const reminderKey = `${subscription.id}:${new Date(subscription.expiry_date).toISOString().slice(0, 10)}`;
            if (this.sentTrialReminderKeys.has(reminderKey)) {
                continue;
            }

            try {
                const email = await this.emailTemplatesService.renderTemplate('trail-end-email', {
                    user_name: subscription.user.fullName || 'User',
                    user_email: subscription.user.email,
                    subscription_plan: subscription.plan?.name || 'Your Plan',
                    end_date: new Date(subscription.expiry_date).toLocaleDateString('en-US'),
                });

                await this.mailService.sendEmail({
                    to: subscription.user.email,
                    subject: email.subject,
                    html: email.html,
                    text: email.text,
                });

                this.sentTrialReminderKeys.add(reminderKey);

                this.notificationService.sendToUser({
                    userId: subscription.user.id,
                    fcmToken: subscription.user.fcm_token,
                    title: 'Subscription Expiring Soon',
                    body: `Your ${subscription.plan?.name || 'plan'} expires on ${new Date(subscription.expiry_date).toLocaleDateString('en-US')}. Renew to keep your progress.`,
                    type: 'subscription_expiring',
                    data: {
                        subscriptionId: subscription.id,
                        expiryDate: new Date(subscription.expiry_date).toISOString(),
                    },
                });
            } catch (error) {
                console.error(
                    `Trial ending reminder send failed for subscription ${subscription.id}:`,
                    error,
                );
            }
        }
    }


    async getMySubscription(userId: string) {
        const subscription = await this.subscriptionRepository.findOne({
            where: {
                user: { id: userId },
                is_active: true
            },
            relations: ['plan'],
            order: { created_at: 'DESC' }
        });

        if (!subscription) throw new NotFoundException('No active subscription found');
        return subscription;
    }


    // ══════════════════════════════════════════════════════════════════
    //  Subscription Management (admin subscriber list)
    // ══════════════════════════════════════════════════════════════════
    async getSubscriberManagement(
        page: number, limit: number,
        search?: string, status?: string, planType?: string,
    ) {
        const qb = this.subscriptionRepository
            .createQueryBuilder('sub')
            .leftJoinAndSelect('sub.user', 'user')
            .leftJoinAndSelect('sub.plan', 'plan')
            .where('plan.plan_type NOT IN (:...exclude)', { exclude: [PlanInterval.FREE, PlanInterval.TRIAL] });

        // Status filter
        if (status) {
            qb.andWhere('sub.status = :status', { status });
        }

        // Plan type filter
        if (planType) {
            qb.andWhere('plan.plan_type = :planType', { planType });
        }

        // Search by user name, email, or ID
        if (search) {
            qb.andWhere(
                '(user.fullName ILIKE :search OR user.email ILIKE :search OR user.id::text ILIKE :search)',
                { search: `%${search}%` },
            );
        }

        qb.orderBy('sub.created_at', 'DESC');

        const [subscriptions, total] = await qb
            .skip((page - 1) * limit)
            .take(limit)
            .getManyAndCount();

        const data = subscriptions.map(sub => ({
            id: sub.id,
            user: {
                id: sub.user?.id,
                fullName: sub.user?.fullName || 'N/A',
                email: sub.user?.email || 'N/A',
                avatar_url: sub.user?.avatar_url || null,
            },
            plan_type: sub.plan?.plan_type || 'N/A',
            plan_name: sub.plan?.name || 'N/A',
            status: sub.status,
            amount: parseFloat(String(sub.amount)) || 0,
            start_date: sub.start_date,
            renewal_date: sub.expiry_date,
            stripe_payment_intent_id: sub.stripe_payment_intent_id || null,
            created_at: sub.created_at,
        }));

        // Footer summary: Active MRR + growth
        const paidPlanTypes = [
            PlanInterval.WEEKLY, PlanInterval.QUARTERLY,
            PlanInterval.SEMI_ANNUAL, PlanInterval.ANNUAL,
        ];

        const toMonthly = (amount: number, pt: PlanInterval): number => {
            switch (pt) {
                case PlanInterval.WEEKLY: return amount * 4.33;
                case PlanInterval.QUARTERLY: return amount / 3;
                case PlanInterval.SEMI_ANNUAL: return amount / 6;
                case PlanInterval.ANNUAL: return amount / 12;
                default: return amount;
            }
        };

        const activeSubs = await this.subscriptionRepository
            .createQueryBuilder('sub')
            .leftJoinAndSelect('sub.plan', 'plan')
            .where('sub.is_active = true')
            .andWhere('sub.status = :st', { st: SubscriptionType.ACTIVE })
            .andWhere('plan.plan_type IN (:...types)', { types: paidPlanTypes })
            .getMany();

        const activeMrr = activeSubs.reduce((sum, s) =>
            sum + toMonthly(parseFloat(String(s.amount)), s.plan.plan_type), 0);

        const now = new Date();
        const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);

        const prevActiveSubs = await this.subscriptionRepository
            .createQueryBuilder('sub')
            .leftJoinAndSelect('sub.plan', 'plan')
            .where('sub.start_date <= :prevEnd', { prevEnd: prevMonthEnd })
            .andWhere('sub.expiry_date >= :prevStart', { prevStart: prevMonthStart })
            .andWhere('plan.plan_type IN (:...types)', { types: paidPlanTypes })
            .getMany();

        const prevMrr = prevActiveSubs.reduce((sum, s) =>
            sum + toMonthly(parseFloat(String(s.amount)), s.plan.plan_type), 0);

        const growth = prevMrr === 0
            ? (activeMrr > 0 ? 100 : 0)
            : Math.round(((activeMrr - prevMrr) / prevMrr) * 1000) / 10;

        return {
            subscribers: data,
            summary: {
                active_mrr: Math.round(activeMrr * 100) / 100,
                growth,
            },
            pagination: {
                page,
                limit,
                total,
                total_pages: Math.ceil(total / limit),
            },
        };
    }


    // ══════════════════════════════════════════════════════════════════
    //  Dashboard Metrics (single combined API)
    // ══════════════════════════════════════════════════════════════════
    async getDashboardMetrics() {
        const now = new Date();
        const currentYear = now.getFullYear();
        const currentMonthStart = new Date(currentYear, now.getMonth(), 1);
        const currentMonthEnd = new Date(currentYear, now.getMonth() + 1, 0, 23, 59, 59);
        const prevMonthStart = new Date(currentYear, now.getMonth() - 1, 1);
        const prevMonthEnd = new Date(currentYear, now.getMonth(), 0, 23, 59, 59);

        const paidPlanTypes = [
            PlanInterval.WEEKLY, PlanInterval.QUARTERLY,
            PlanInterval.SEMI_ANNUAL, PlanInterval.ANNUAL,
        ];

        const toMonthly = (amount: number, planType: PlanInterval): number => {
            switch (planType) {
                case PlanInterval.WEEKLY: return amount * 4.33;
                case PlanInterval.QUARTERLY: return amount / 3;
                case PlanInterval.SEMI_ANNUAL: return amount / 6;
                case PlanInterval.ANNUAL: return amount / 12;
                default: return amount;
            }
        };

        const pctChange = (current: number, previous: number): number => {
            if (previous === 0) return current > 0 ? 100 : 0;
            return Math.round(((current - previous) / previous) * 1000) / 10;
        };

        // ── 1. Current MRR (currently active paid subs) ──
        const currentActiveSubs = await this.subscriptionRepository
            .createQueryBuilder('sub')
            .leftJoinAndSelect('sub.plan', 'plan')
            .where('sub.is_active = :active', { active: true })
            .andWhere('sub.status = :status', { status: SubscriptionType.ACTIVE })
            .andWhere('plan.plan_type IN (:...types)', { types: paidPlanTypes })
            .getMany();

        const mrr = currentActiveSubs.reduce((sum, sub) =>
            sum + toMonthly(parseFloat(String(sub.amount)), sub.plan.plan_type), 0);
        const activeCount = currentActiveSubs.length;

        // ── 2. Previous month MRR (subs that were active during prev month) ──
        const prevActiveSubs = await this.subscriptionRepository
            .createQueryBuilder('sub')
            .leftJoinAndSelect('sub.plan', 'plan')
            .where('sub.start_date <= :prevEnd', { prevEnd: prevMonthEnd })
            .andWhere('sub.expiry_date >= :prevStart', { prevStart: prevMonthStart })
            .andWhere('plan.plan_type IN (:...types)', { types: paidPlanTypes })
            .getMany();

        const prevMrr = prevActiveSubs.reduce((sum, sub) =>
            sum + toMonthly(parseFloat(String(sub.amount)), sub.plan.plan_type), 0);
        const prevActiveCount = prevActiveSubs.length;

        // ── 3. ARR & ARPU ──
        const arr = mrr * 12;
        const prevArr = prevMrr * 12;
        const arpu = activeCount > 0 ? mrr / activeCount : 0;
        const prevArpu = prevActiveCount > 0 ? prevMrr / prevActiveCount : 0;

        // ── 4. Revenue Trends (current year, annual vs monthly split) ──
        const revenueTrends = await this.subscriptionRepository
            .createQueryBuilder('sub')
            .leftJoin('sub.plan', 'plan')
            .select(`EXTRACT(MONTH FROM sub.created_at)`, 'month_num')
            .addSelect(`TO_CHAR(sub.created_at, 'Mon')`, 'month_label')
            .addSelect(`SUM(CASE WHEN plan.plan_type = :annualType THEN sub.amount ELSE 0 END)`, 'annual_revenue')
            .addSelect(`SUM(CASE WHEN plan.plan_type != :annualType THEN sub.amount ELSE 0 END)`, 'monthly_revenue')
            .where('sub.status = :status', { status: SubscriptionType.ACTIVE })
            .andWhere('EXTRACT(YEAR FROM sub.created_at) = :year', { year: currentYear })
            .andWhere('plan.plan_type NOT IN (:...excludeTypes)', { excludeTypes: [PlanInterval.FREE, PlanInterval.TRIAL] })
            .setParameter('annualType', PlanInterval.ANNUAL)
            .groupBy(`EXTRACT(MONTH FROM sub.created_at)`)
            .addGroupBy(`TO_CHAR(sub.created_at, 'Mon')`)
            .orderBy(`EXTRACT(MONTH FROM sub.created_at)`, 'ASC')
            .getRawMany();

        // ── 5. Trial to Paid Conversion ──
        const conversionData = await this.subscriptionRepository.query(`
            SELECT
                (SELECT COUNT(DISTINCT sub."userId")
                 FROM subscriptions sub
                 JOIN subscription_plans p ON sub."planId" = p.id
                 WHERE p.plan_type IN ('free', 'trial')) as total_trial_users,
                (SELECT COUNT(DISTINCT sub."userId")
                 FROM subscriptions sub
                 JOIN subscription_plans p ON sub."planId" = p.id
                 WHERE sub.status = 'active'
                 AND p.plan_type NOT IN ('free', 'trial', 'lifetime')
                 AND sub."userId" IN (
                     SELECT DISTINCT s2."userId"
                     FROM subscriptions s2
                     JOIN subscription_plans p2 ON s2."planId" = p2.id
                     WHERE p2.plan_type IN ('free', 'trial')
                 )) as converted_users
        `);

        const totalTrials = parseInt(conversionData[0]?.total_trial_users || '0');
        const convertedCount = parseInt(conversionData[0]?.converted_users || '0');
        const conversionRate = totalTrials > 0
            ? Math.round((convertedCount / totalTrials) * 1000) / 10 : 0;

        // Previous month conversion (exclude current month data)
        const prevConversionData = await this.subscriptionRepository.query(`
            SELECT
                (SELECT COUNT(DISTINCT sub."userId")
                 FROM subscriptions sub
                 JOIN subscription_plans p ON sub."planId" = p.id
                 WHERE p.plan_type IN ('free', 'trial')
                 AND sub.created_at < $1) as total_trial_users,
                (SELECT COUNT(DISTINCT sub."userId")
                 FROM subscriptions sub
                 JOIN subscription_plans p ON sub."planId" = p.id
                 WHERE sub.status = 'active'
                 AND p.plan_type NOT IN ('free', 'trial', 'lifetime')
                 AND sub.created_at < $1
                 AND sub."userId" IN (
                     SELECT DISTINCT s2."userId"
                     FROM subscriptions s2
                     JOIN subscription_plans p2 ON s2."planId" = p2.id
                     WHERE p2.plan_type IN ('free', 'trial')
                     AND s2.created_at < $1
                 )) as converted_users
        `, [currentMonthStart]);

        const prevTotalTrials = parseInt(prevConversionData[0]?.total_trial_users || '0');
        const prevConvertedCount = parseInt(prevConversionData[0]?.converted_users || '0');
        const prevConversionRate = prevTotalTrials > 0
            ? Math.round((prevConvertedCount / prevTotalTrials) * 1000) / 10 : 0;
        const conversionChange = Math.round((conversionRate - prevConversionRate) * 10) / 10;

        // ── 6. Monthly Churn Rate ──
        const churnedThisMonth = await this.subscriptionRepository
            .createQueryBuilder('sub')
            .leftJoin('sub.plan', 'plan')
            .where('sub.status IN (:...statuses)', { statuses: [SubscriptionType.EXPIRED, SubscriptionType.DISABLED] })
            .andWhere('sub.updated_at >= :start', { start: currentMonthStart })
            .andWhere('sub.updated_at <= :end', { end: currentMonthEnd })
            .andWhere('plan.plan_type NOT IN (:...exclude)', { exclude: [PlanInterval.FREE, PlanInterval.TRIAL] })
            .getCount();

        const activeAtMonthStart = await this.subscriptionRepository
            .createQueryBuilder('sub')
            .leftJoin('sub.plan', 'plan')
            .where('sub.start_date < :start', { start: currentMonthStart })
            .andWhere('sub.expiry_date >= :monthStart', { monthStart: currentMonthStart })
            .andWhere('plan.plan_type NOT IN (:...exclude)', { exclude: [PlanInterval.FREE, PlanInterval.TRIAL] })
            .getCount();

        const churnRate = activeAtMonthStart > 0
            ? Math.round((churnedThisMonth / activeAtMonthStart) * 1000) / 10 : 0;

        // Previous month churn
        const churnedPrevMonth = await this.subscriptionRepository
            .createQueryBuilder('sub')
            .leftJoin('sub.plan', 'plan')
            .where('sub.status IN (:...statuses)', { statuses: [SubscriptionType.EXPIRED, SubscriptionType.DISABLED] })
            .andWhere('sub.updated_at >= :start', { start: prevMonthStart })
            .andWhere('sub.updated_at <= :end', { end: prevMonthEnd })
            .andWhere('plan.plan_type NOT IN (:...exclude)', { exclude: [PlanInterval.FREE, PlanInterval.TRIAL] })
            .getCount();

        const activeAtPrevMonthStart = await this.subscriptionRepository
            .createQueryBuilder('sub')
            .leftJoin('sub.plan', 'plan')
            .where('sub.start_date < :start', { start: prevMonthStart })
            .andWhere('sub.expiry_date >= :monthStart', { monthStart: prevMonthStart })
            .andWhere('plan.plan_type NOT IN (:...exclude)', { exclude: [PlanInterval.FREE, PlanInterval.TRIAL] })
            .getCount();

        const prevChurnRate = activeAtPrevMonthStart > 0
            ? Math.round((churnedPrevMonth / activeAtPrevMonthStart) * 1000) / 10 : 0;
        const churnChange = Math.round((churnRate - prevChurnRate) * 10) / 10;

        return {
            total_mrr: { value: Math.round(mrr * 100) / 100, change: pctChange(mrr, prevMrr) },
            active_subscribers: { value: activeCount, change: pctChange(activeCount, prevActiveCount) },
            annual_run_rate: { value: Math.round(arr * 100) / 100, change: pctChange(arr, prevArr) },
            avg_revenue_per_user: { value: Math.round(arpu * 100) / 100, change: pctChange(arpu, prevArpu) },
            revenue_trends: revenueTrends.map(r => ({
                month: r.month_label?.trim(),
                annual_revenue: parseFloat(r.annual_revenue) || 0,
                monthly_revenue: parseFloat(r.monthly_revenue) || 0,
            })),
            trial_to_paid_conversion: { value: conversionRate, change: conversionChange },
            monthly_churn_rate: { value: churnRate, change: churnChange },
        };
    }


    // ══════════════════════════════════════════════════════════════════
    //  Monthly Breakdown (independent API with pagination + filters)
    // ══════════════════════════════════════════════════════════════════
    async getMonthlyBreakdown(page: number, limit: number, year?: number, planType?: string) {
        const targetYear = year || new Date().getFullYear();
        const params: any[] = [targetYear];
        let planFilter = '';
        if (planType) {
            params.push(planType);
            planFilter = `AND p.plan_type = $${params.length}`;
        }

        // ── New subs + renewals + revenue per month (by created_at) ──
        const subsPerMonth = await this.subscriptionRepository.query(`
            SELECT
                EXTRACT(MONTH FROM sub.created_at)::int as month_num,
                TO_CHAR(sub.created_at, 'FMMonth YYYY') as month_name,
                COUNT(*) as total_subs,
                COALESCE(SUM(sub.amount), 0) as net_revenue
            FROM subscriptions sub
            JOIN subscription_plans p ON sub."planId" = p.id
            WHERE EXTRACT(YEAR FROM sub.created_at) = $1
            AND sub.status = 'active'
            AND p.plan_type NOT IN ('free', 'trial')
            ${planFilter}
            GROUP BY month_num, month_name
            ORDER BY month_num DESC
        `, params);

        // ── Renewals per month (users who had a previous paid sub) ──
        const renewalsPerMonth = await this.subscriptionRepository.query(`
            SELECT
                EXTRACT(MONTH FROM sub.created_at)::int as month_num,
                COUNT(*) as renewals
            FROM subscriptions sub
            JOIN subscription_plans p ON sub."planId" = p.id
            WHERE EXTRACT(YEAR FROM sub.created_at) = $1
            AND sub.status = 'active'
            AND p.plan_type NOT IN ('free', 'trial')
            ${planFilter}
            AND EXISTS (
                SELECT 1 FROM subscriptions s2
                JOIN subscription_plans p2 ON s2."planId" = p2.id
                WHERE s2."userId" = sub."userId"
                AND s2.created_at < sub.created_at
                AND p2.plan_type NOT IN ('free', 'trial')
            )
            GROUP BY month_num
        `, params);

        // ── Cancellations per month (by updated_at) ──
        const cancellationsPerMonth = await this.subscriptionRepository.query(`
            SELECT
                EXTRACT(MONTH FROM sub.updated_at)::int as month_num,
                COUNT(*) as cancellations
            FROM subscriptions sub
            JOIN subscription_plans p ON sub."planId" = p.id
            WHERE EXTRACT(YEAR FROM sub.updated_at) = $1
            AND sub.status IN ('expired', 'disabled')
            AND p.plan_type NOT IN ('free', 'trial')
            ${planFilter}
            GROUP BY month_num
        `, params);

        // ── Combine results ──
        const renewalMap = new Map<number, number>(renewalsPerMonth.map((r: any) => [r.month_num, parseInt(r.renewals)]));
        const cancellationMap = new Map<number, number>(cancellationsPerMonth.map((c: any) => [c.month_num, parseInt(c.cancellations)]));

        const monthData: any[] = [];

        for (const s of subsPerMonth) {
            const monthNum = s.month_num;
            const renewals = renewalMap.get(monthNum) || 0;
            monthData.push({
                month: s.month_name,
                month_num: monthNum,
                new_subs: parseInt(s.total_subs) - renewals,
                renewals,
                cancellations: cancellationMap.get(monthNum) || 0,
                net_revenue: parseFloat(s.net_revenue) || 0,
            });
            cancellationMap.delete(monthNum);
        }

        // Include months that only have cancellations (no new subs)
        for (const [monthNum, cancellations] of cancellationMap) {
            const monthDate = new Date(targetYear, monthNum - 1, 1);
            monthData.push({
                month: monthDate.toLocaleString('en-US', { month: 'long' }) + ' ' + targetYear,
                month_num: monthNum,
                new_subs: 0,
                renewals: 0,
                cancellations,
                net_revenue: 0,
            });
        }

        // Sort newest first
        monthData.sort((a, b) => b.month_num - a.month_num);

        // Remove month_num from output and paginate
        const total = monthData.length;
        const totalPages = Math.ceil(total / limit);
        const paginatedData = monthData
            .slice((page - 1) * limit, page * limit)
            .map(({ month_num, ...rest }) => rest);

        return {
            data: paginatedData,
            pagination: { page, limit, total, total_pages: totalPages },
        };
    }




    // ══════════════════════════════════════════════════════════════════
    //  RevenueCat (Apple IAP) Webhook Handler
    // ══════════════════════════════════════════════════════════════════

    async handleRevenueCatWebhook(payload: any) {
        const event = payload.event;
        if (!event) {
            console.log('[RevenueCat] No event in payload');
            return { received: true };
        }

        const eventType = event.type as string;
        const userId = event.app_user_id as string;
        const expirationMs = event.expiration_at_ms as number | null;
        const productId = event.product_id as string;

        console.log(`[RevenueCat] Event: ${eventType} | User: ${userId} | Product: ${productId}`);

        switch (eventType) {
            case 'INITIAL_PURCHASE':
            case 'RENEWAL':
            case 'UNCANCELLATION':
                await this.activateAppleSubscription(userId, productId, expirationMs);
                break;

            case 'CANCELLATION':
            case 'EXPIRATION':
            case 'BILLING_ISSUE':
                await this.deactivateAppleSubscription(userId);
                break;

            case 'TRANSFER': {
                const transferredTo: string[] = event.transferred_to ?? [];
                const transferredFrom: string[] = event.transferred_from ?? [];

                console.log(`[RevenueCat] TRANSFER | From: ${transferredFrom} | To: ${transferredTo}`);

                // Find the active subscription from the old user to copy it
                let sourceSub: Subscription | null = null;
                for (const fromUserId of transferredFrom) {
                    const fromUser = await this.usersRepository.findOne({ where: { id: fromUserId } });
                    if (fromUser) {
                        sourceSub = await this.subscriptionRepository.findOne({
                            where: { user: { id: fromUserId }, is_active: true },
                            relations: ['plan'],
                        });
                        await this.deactivateAppleSubscription(fromUserId);
                    }
                }

                // Activate for each new user, copying the plan from the source sub
                for (const toUserId of transferredTo) {
                    const plan = sourceSub?.plan ?? null;
                    const expiryMs = sourceSub?.expiry_date ? new Date(sourceSub.expiry_date).getTime() : null;
                    await this.transferSubscriptionToUser(toUserId, plan, expiryMs);
                }
                break;
            }

            default:
                console.log(`[RevenueCat] Unhandled event: ${eventType}`);
        }

        return { received: true };
    }

    private async activateAppleSubscription(
        userId: string,
        productId: string,
        expirationMs: number | null,
    ) {
        // Product ID → DB Plan UUID mapping
        const productToPlanMap: Record<string, string> = {
            'com.nurseprep.monthly_pro': '126b7f1e-be9b-4295-9a73-4724b677d4c3',
        };

        const planId = productToPlanMap[productId];
        if (!planId) {
            console.error(`[RevenueCat] Unknown product ID: ${productId}`);
            return;
        }

        const user = await this.usersRepository.findOne({
            where: { id: userId },
        });
        if (!user) {
            console.error(`[RevenueCat] User not found: ${userId}`);
            return;
        }

        const plan = await this.subscriptionPlanRepository.findOneBy({ id: planId });
        if (!plan) {
            console.error(`[RevenueCat] Plan not found: ${planId}`);
            return;
        }

        await this.subscriptionRepository.update(
            { user: { id: userId }, is_active: true },
            { is_active: false, status: SubscriptionType.EXPIRED },
        );

        const startDate = new Date();
        const expiryDate = expirationMs
            ? new Date(expirationMs)
            : (() => {
                const d = new Date();
                d.setDate(d.getDate() + plan.duration_days);
                return d;
            })();

        const newSubscription = this.subscriptionRepository.create({
            user: user,
            plan: plan,
            status: SubscriptionType.ACTIVE,
            amount: plan.price,
            start_date: startDate,
            expiry_date: expiryDate,
            is_active: true,
        });

        await this.subscriptionRepository.save(newSubscription);

        this.notificationService.sendToUser({
            userId: user.id,
            fcmToken: user.fcm_token,
            title: 'Subscription Activated! 🎉',
            body: `Your ${plan.name} is now active. Happy studying!`,
            type: 'payment_success',
            data: { planId: plan.id, amount: String(plan.price) },
        });

        this.notificationService.sendToAdmins({
            title: 'New Apple IAP Purchase',
            body: `${user.email} purchased ${plan.name} via Apple IAP — $${plan.price}`,
            type: 'payment_success',
            data: { userId, planId: plan.id, amount: String(plan.price) },
        });

        console.log(`[RevenueCat] ✅ Activated ${plan.name} for ${user.email}`);
    }

    private async deactivateAppleSubscription(userId: string) {
        const user = await this.usersRepository.findOne({
            where: { id: userId },
        });
        if (!user) {
            console.error(`[RevenueCat] User not found for deactivation: ${userId}`);
            return;
        }

        const freePlan = await this.subscriptionPlanRepository.findOne({
            where: { plan_type: PlanInterval.FREE },
        });
        if (!freePlan) {
            console.error('[RevenueCat] Free plan not found!');
            return;
        }

        await this.subscriptionRepository.update(
            { user: { id: userId }, is_active: true },
            { is_active: false, status: SubscriptionType.EXPIRED },
        );

        const expiryDate = new Date();
        expiryDate.setDate(expiryDate.getDate() + freePlan.duration_days);

        const freeSub = this.subscriptionRepository.create({
            user: user,
            plan: freePlan,
            status: SubscriptionType.TRIALING,
            amount: 0,
            start_date: new Date(),
            expiry_date: expiryDate,
            is_active: true,
        });

        await this.subscriptionRepository.save(freeSub);

        await this.refreshTokenRepository.delete({ user: { id: userId } });

        this.notificationService.sendToUser({
            userId: user.id,
            fcmToken: user.fcm_token,
            title: 'Subscription Expired',
            body: 'Your subscription has expired. Renew to continue accessing premium features.',
            type: 'subscription_expired',
            data: {},
        });

        console.log(`[RevenueCat] ✅ Deactivated subscription for ${user.email}`);
    }

    private async transferSubscriptionToUser(userId: string, plan: SubscriptionPlan | null, expiryMs: number | null) {
        const user = await this.usersRepository.findOne({ where: { id: userId } });
        if (!user) {
            console.error(`[RevenueCat] TRANSFER target user not found: ${userId}`);
            return;
        }

        const targetPlan = plan ?? await this.subscriptionPlanRepository.findOne({
            where: { plan_type: PlanInterval.FREE },
        });
        if (!targetPlan) {
            console.error(`[RevenueCat] TRANSFER plan not found for user: ${userId}`);
            return;
        }

        await this.subscriptionRepository.update(
            { user: { id: userId }, is_active: true },
            { is_active: false, status: SubscriptionType.EXPIRED },
        );

        const expiryDate = expiryMs
            ? new Date(expiryMs)
            : (() => { const d = new Date(); d.setDate(d.getDate() + targetPlan.duration_days); return d; })();

        const newSub = this.subscriptionRepository.create({
            user,
            plan: targetPlan,
            status: SubscriptionType.ACTIVE,
            amount: targetPlan.price,
            start_date: new Date(),
            expiry_date: expiryDate,
            is_active: true,
        });
        await this.subscriptionRepository.save(newSub);

        this.notificationService.sendToUser({
            userId: user.id,
            fcmToken: user.fcm_token,
            title: 'Subscription Activated! 🎉',
            body: `Your ${targetPlan.name} is now active. Happy studying!`,
            type: 'payment_success',
            data: { planId: targetPlan.id, amount: String(targetPlan.price) },
        });

        console.log(`[RevenueCat] ✅ TRANSFER activated ${targetPlan.name} for ${user.email}`);
    }

}
