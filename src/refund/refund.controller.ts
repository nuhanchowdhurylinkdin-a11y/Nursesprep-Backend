import {
    Controller, Get, Post, Patch, Body, Param,
    UseGuards, Query
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RolesGuard } from 'src/common/guard/role.guard';
import { Roles } from 'src/common/decorator/role.decorator';
import { Role } from 'src/common/enums/role.enum';

import { RefundService } from './refund.service';
import { CreateRefundDto, RetryPaymentDto, UpdateRefundStatusDto } from './dto/refund.dto';


@Controller('refunds')
@UseGuards(AuthGuard('jwt-access'), RolesGuard)
export class RefundController {
    constructor(private readonly refundService: RefundService) { }

    // ─── FAILED PAYMENTS ──────────────────────────────────────────────────────

    /** GET /refunds/failed-payments — list all pending failed payments */
    @Roles(Role.Admin)
    @Get('failed-payments')
    async getFailedPayments() {
        const data = await this.refundService.getAllFailedPayments();
        return { message: 'Failed payments fetched', data };
    }

    /** GET /refunds/failed-payments/count */
    @Roles(Role.Admin)
    @Get('failed-payments/count')
    async getFailedPaymentsCount() {
        const data = await this.refundService.getFailedPaymentsCount();
        return { message: 'Failed payment count fetched', data };
    }

    /**
     * POST /refunds/failed-payments/retry
     * Body: { failedPaymentId, planId }
     * Returns a Stripe clientSecret for the frontend to re-confirm payment.
     */
    @Roles(Role.Admin)
    @Post('failed-payments/retry')
    async retryPayment(@Body() dto: RetryPaymentDto) {
        const data = await this.refundService.retryPayment(dto.failedPaymentId, dto.planId);
        return { message: 'Retry payment intent created', data };
    }

    /** PATCH /refunds/failed-payments/:id/resolve */
    @Roles(Role.Admin)
    @Patch('failed-payments/:id/resolve')
    async resolveFailedPayment(@Param('id') id: string) {
        const data = await this.refundService.resolveFailedPayment(id);
        return { message: 'Failed payment resolved', data };
    }

    // ─── REFUNDS ──────────────────────────────────────────────────────────────

    /** GET /refunds — all refund requests */
    @Roles(Role.Admin)
    @Get()
    async getAllRefunds() {
        const data = await this.refundService.getAllRefunds();
        return { message: 'Refunds fetched', data };
    }

    /** GET /refunds/summary */
    @Roles(Role.Admin)
    @Get('summary')
    async getSummary() {
        const data = await this.refundService.getRefundSummary();
        return { message: 'Refund summary fetched', data };
    }

    /** GET /refunds/:id */
    @Roles(Role.Admin)
    @Get(':id')
    async getRefund(@Param('id') id: string) {
        const data = await this.refundService.getRefundById(id);
        return { message: 'Refund fetched', data };
    }

    /**
     * POST /refunds
     * Create a new refund request manually (admin).
     */
    @Roles(Role.Admin)
    @Post()
    async createRefund(@Body() dto: CreateRefundDto) {
        const data = await this.refundService.createRefund(dto);
        return { message: 'Refund request created', data };
    }

    /**
     * POST /refunds/:id/process
     * Triggers the actual Stripe refund and marks as processed.
     */
    @Roles(Role.Admin)
    @Post(':id/process')
    async processRefund(@Param('id') id: string) {
        const data = await this.refundService.processRefund(id);
        return { message: 'Refund processed successfully', data };
    }

    /**
     * PATCH /refunds/:id/status
     * Manually update status (approve/reject/pending).
     */
    @Roles(Role.Admin)
    @Patch(':id/status')
    async updateStatus(@Param('id') id: string, @Body() dto: UpdateRefundStatusDto) {
        const data = await this.refundService.updateRefundStatus(id, dto);
        return { message: 'Refund status updated', data };
    }
}