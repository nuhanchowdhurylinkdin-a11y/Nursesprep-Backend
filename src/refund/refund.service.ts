import {
    Injectable, NotFoundException, BadRequestException,
    InternalServerErrorException
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

import { Users } from 'src/users/entities/users.entity';
import { Subscription } from 'src/subscription/entity/subscription.entity';
import { MailService } from 'src/mail/mail.service';
import { EmailTemplatesService } from 'src/admin-settings/email-templates/email-templates.service';
import { Refund, RefundStatus } from './entity/refund.entity';
import { FailedPayment, FailedPaymentStatus } from './entity/failed-payment.entity';
import { CreateRefundDto, UpdateRefundStatusDto } from './dto/refund.dto';
import { NotificationService } from 'src/notification/notification.service';

@Injectable()
export class RefundService {
    private stripe: Stripe;

    constructor(
        private readonly configService: ConfigService,
        @InjectRepository(Refund)
        private readonly refundRepository: Repository<Refund>,
        @InjectRepository(FailedPayment)
        private readonly failedPaymentRepository: Repository<FailedPayment>,
        @InjectRepository(Users)
        private readonly usersRepository: Repository<Users>,
        @InjectRepository(Subscription)
        private readonly subscriptionRepository: Repository<Subscription>,
        private readonly mailService: MailService,
        private readonly emailTemplatesService: EmailTemplatesService,
        private readonly notificationService: NotificationService,
    ) {
        this.stripe = new Stripe(this.configService.get('stripe.secretKey')!, {
            apiVersion: '2025-01-27.acacia' as any,
        });
    }

    // ─── FAILED PAYMENTS ──────────────────────────────────────────────────────

    /** List all failed payments (admin) */
    async getAllFailedPayments(): Promise<FailedPayment[]> {
        return this.failedPaymentRepository.find({
            where: { status: FailedPaymentStatus.PENDING },
            relations: ['user', 'subscription'],
            order: { created_at: 'DESC' },
        });
    }

    async getFailedPaymentsCount(): Promise<{ count: number }> {
        const count = await this.failedPaymentRepository.count({
            where: { status: FailedPaymentStatus.PENDING },
        });
        return { count };
    }

    /**
     * Called from SubscriptionService / Stripe webhook when a payment fails.
     * Creates or increments a FailedPayment record.
     */
    async recordFailedPayment(params: {
        userId: string;
        subscriptionId?: string;
        amount: number;
        errorType: string;
        stripePaymentIntentId?: string;
    }): Promise<FailedPayment> {
        const user = await this.usersRepository.findOneBy({ id: params.userId });
        if (!user) throw new NotFoundException('User not found');

        // Check if there's already an open record for this payment intent
        if (params.stripePaymentIntentId) {
            const existing = await this.failedPaymentRepository.findOne({
                where: {
                    stripe_payment_intent_id: params.stripePaymentIntentId,
                    status: FailedPaymentStatus.PENDING,
                },
            });
            if (existing) {
                existing.attempts += 1;
                existing.error_type = params.errorType;
                return this.failedPaymentRepository.save(existing);
            }
        }

        const record = this.failedPaymentRepository.create({
            user,
            amount: params.amount,
            error_type: params.errorType,
            stripe_payment_intent_id: params.stripePaymentIntentId,
            attempts: 1,
            status: FailedPaymentStatus.PENDING,
        });

        if (params.subscriptionId) {
            const sub = await this.subscriptionRepository.findOneBy({ id: params.subscriptionId });
            if (sub) record.subscription = sub;
        }

        return this.failedPaymentRepository.save(record);
    }

    /**
     * Retry payment: create a new PaymentIntent for the user and plan.
     * Returns the clientSecret for the frontend to confirm.
     */
    async retryPayment(failedPaymentId: string, planId: string) {
        const failed = await this.failedPaymentRepository.findOne({
            where: { id: failedPaymentId },
            relations: ['user'],
        });
        if (!failed) throw new NotFoundException('Failed payment record not found');
        if (failed.status !== FailedPaymentStatus.PENDING) {
            throw new BadRequestException('This payment is no longer pending');
        }
        if (failed.attempts >= failed.max_attempts) {
            throw new BadRequestException('Maximum retry attempts reached. Please contact the user.');
        }

        const paymentIntent = await this.stripe.paymentIntents.create({
            amount: Math.round(Number(failed.amount) * 100),
            currency: 'usd',
            metadata: { userId: failed.user.id, planId, failedPaymentId },
            automatic_payment_methods: { enabled: true },
        });

        // Increment attempt count
        failed.attempts += 1;
        await this.failedPaymentRepository.save(failed);

        return {
            clientSecret: paymentIntent.client_secret,
            amount: failed.amount,
            currency: 'usd',
        };
    }

    /** Mark a failed payment as resolved (e.g. after successful retry or manual fix) */
    async resolveFailedPayment(failedPaymentId: string): Promise<FailedPayment> {
        const record = await this.failedPaymentRepository.findOneBy({ id: failedPaymentId });
        if (!record) throw new NotFoundException('Failed payment record not found');
        record.status = FailedPaymentStatus.RESOLVED;
        return this.failedPaymentRepository.save(record);
    }

    // ─── REFUNDS ──────────────────────────────────────────────────────────────

    /** Create a refund request (admin-initiated or triggered) */
    async createRefund(dto: CreateRefundDto): Promise<Refund> {
        const user = await this.usersRepository.findOneBy({ id: dto.userId });
        if (!user) throw new NotFoundException('User not found');

        const refund = this.refundRepository.create({
            user,
            amount: dto.amount,
            reason: dto.reason,
            notes: dto.notes,
            stripe_payment_intent_id: dto.stripe_payment_intent_id,
            status: RefundStatus.PENDING,
        });

        if (dto.subscriptionId) {
            const sub = await this.subscriptionRepository.findOneBy({ id: dto.subscriptionId });
            if (sub) refund.subscription = sub;
        }

        const saved = await this.refundRepository.save(refund);

        this.notificationService.sendToAdmins({
            title: 'New Refund Request',
            body: `${user.email} requested a refund of $${dto.amount} — "${dto.reason}"`,
            type: 'refund_request',
            data: { userId: dto.userId, amount: String(dto.amount), refundId: saved.id },
        });

        return saved;
    }

    /** Get all refund requests */
    async getAllRefunds(): Promise<Refund[]> {
        return this.refundRepository.find({
            relations: ['user', 'subscription'],
            order: { created_at: 'DESC' },
        });
    }

    async getRefundById(id: string): Promise<Refund> {
        const refund = await this.refundRepository.findOne({
            where: { id },
            relations: ['user', 'subscription'],
        });
        if (!refund) throw new NotFoundException('Refund not found');
        return refund;
    }

    /**
     * Process a refund on Stripe and mark it as processed.
     * Requires a stripe_payment_intent_id on the refund record.
     */
    async processRefund(refundId: string): Promise<Refund> {
        const refund = await this.getRefundById(refundId);

        if (refund.status === RefundStatus.PROCESSED) {
            throw new BadRequestException('Refund has already been processed');
        }
        if (!refund.stripe_payment_intent_id) {
            throw new BadRequestException(
                'No Stripe payment intent ID found. Cannot process via Stripe automatically. Update status manually.'
            );
        }

        try {
            const stripeRefund = await this.stripe.refunds.create({
                payment_intent: refund.stripe_payment_intent_id,
                amount: Math.round(Number(refund.amount) * 100),
            });

            refund.stripe_refund_id = stripeRefund.id;
            refund.status = RefundStatus.PROCESSED;

            const saved = await this.refundRepository.save(refund);

            await this.sendRefundConfirmationEmail(refund);

            this.notificationService.sendToAdmins({
                title: 'Refund Processed',
                body: `Refund of $${refund.amount} processed for ${refund.user?.email || 'a user'} via Stripe`,
                type: 'refund_processed',
                data: { refundId: saved.id, amount: String(refund.amount), stripeRefundId: stripeRefund.id },
            });

            if (refund.user) {
                this.notificationService.sendToUser({
                    userId: refund.user.id,
                    fcmToken: refund.user.fcm_token,
                    title: 'Refund Processed',
                    body: `Your refund of $${refund.amount} has been processed. It will appear in 5-10 business days.`,
                    type: 'refund_processed',
                    data: { refundId: saved.id, amount: String(refund.amount) },
                });
            }

            return saved;
        } catch (error: any) {
            console.error('Stripe refund error:', error);
            throw new InternalServerErrorException(
                `Stripe refund failed: ${error.message}`
            );
        }
    }

    /** Manually update refund status (approve / reject / pending) */
    async updateRefundStatus(refundId: string, dto: UpdateRefundStatusDto): Promise<Refund> {
        const refund = await this.getRefundById(refundId);
        refund.status = dto.status;
        if (dto.notes) refund.notes = dto.notes;
        return this.refundRepository.save(refund);
    }

    // ─── DASHBOARD SUMMARY ────────────────────────────────────────────────────

    async getRefundSummary() {
        const [total, pending, processed, rejected] = await Promise.all([
            this.refundRepository.count(),
            this.refundRepository.count({ where: { status: RefundStatus.PENDING } }),
            this.refundRepository.count({ where: { status: RefundStatus.PROCESSED } }),
            this.refundRepository.count({ where: { status: RefundStatus.REJECTED } }),
        ]);

        const totalAmountResult = await this.refundRepository
            .createQueryBuilder('r')
            .select('SUM(r.amount)', 'total')
            .where('r.status = :status', { status: RefundStatus.PROCESSED })
            .getRawOne();

        return {
            total,
            pending,
            processed,
            rejected,
            totalRefundedAmount: parseFloat(totalAmountResult.total) || 0,
        };
    }

    // ─── PRIVATE HELPERS ──────────────────────────────────────────────────────

    private async sendRefundConfirmationEmail(refund: Refund) {
        try {
            const email = await this.emailTemplatesService.renderTemplate('refund-confirmation' as any, {
                user_name: refund.user.fullName || 'User',
                user_email: refund.user.email,
                amount: String(refund.amount),
                reason: refund.reason,
                refund_id: refund.id,
            });
            await this.mailService.sendEmail({
                to: refund.user.email,
                subject: email.subject,
                html: email.html,
                text: email.text,
            });
        } catch (err) {
            console.error('Refund confirmation email failed:', err);
        }
    }
}