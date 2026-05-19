import { BadRequestException, Body, Controller, Delete, Get, Patch, Param, Post, Query, Req, UseGuards, Headers } from '@nestjs/common';
import { UpdateSubscriptionPlanDto } from './dto/update-subscription-plan.dto';
import { AuthGuard } from '@nestjs/passport';
import { CreateSubscriptionPlanDto } from './dto/create-subscription-plan.dto';
import { SubscriptionService } from './subscription.service';
import { RolesGuard } from 'src/common/guard/role.guard';
import { Role } from 'src/common/enums/role.enum';
import { Roles } from 'src/common/decorator/role.decorator';
import { User } from 'src/common/decorator/user.decorator';
import { Stripe } from 'stripe';
import { ConfigService } from '@nestjs/config';


// This controller handles subscription-related operations, such as creating and retrieving subscription plans.
@Controller('subscription')
export class SubscriptionController {



    constructor(
        private readonly configService: ConfigService,
        private readonly subscriptionService: SubscriptionService // Service to handle subscription business logic.
    ) { }

    // Creates a new subscription plan. Only accessible by admins.
    @UseGuards(AuthGuard('jwt-access')) // Ensures the user is authenticated using JWT.
    @Roles(Role.Admin) // Restricts access to users with the Admin role.
    @Post('create-plan')
    async createPlans(@Body() createDto: CreateSubscriptionPlanDto) {
        const plan = await this.subscriptionService.createPlan(createDto); // Delegates plan creation to the service.
        return {
            message: 'Subscription plan created successfully',
            data: plan
        };
    }

    // ------------------------------ For payment we have to use this -------------------------------
    @Post('create-payment-intent')
    @UseGuards(AuthGuard('jwt-access'))
    async createPaymentIntent(
        @User('sub') userId: string,
        @Body('planId') planId: string
    ) {
        return await this.subscriptionService.createPaymentIntent(userId, planId);
    }

    @Post('create-checkout-session')
    @UseGuards(AuthGuard('jwt-access'))
    async createCheckoutSession(
        @User('sub') userId: string,
        @Body('planId') planId: string,
    ) {
        return await this.subscriptionService.createCheckoutSession(userId, planId);
    }

    @Post('webhook')
    async handleStripeWebhook(
        @Req() req: any,
        @Headers('stripe-signature') sig: string
    ) {
        if (!sig) {
            throw new BadRequestException('Missing stripe-signature header');
        }
        return await this.subscriptionService.handleWebhook(req.rawBody, sig);
    }

    @Post('webhook/revenuecat')
    async handleRevenueCatWebhook(
        @Req() req: any,
        @Headers('authorization') authHeader: string,
    ) {
        const secret = this.configService.get('REVENUECAT_WEBHOOK_SECRET');
        if (authHeader !== `Bearer ${secret}`) {
            throw new BadRequestException('Unauthorized webhook request');
        }
        return await this.subscriptionService.handleRevenueCatWebhook(req.body);
    }

    // ------------------------------ End -------------------------------

    // Retrieves all subscription plans. Only accessible by admins.
    @UseGuards(AuthGuard('jwt-access'), RolesGuard) // Ensures the user is authenticated and has the correct role.
    @Roles(Role.Admin) // Restricts access to users with the Admin role.
    @Get('plans')
    async getAllPlans() {
        const plans = await this.subscriptionService.findAllPlans(); // Delegates fetching plans to the service.
        return {
            message: 'All subscription plans fetched',
            data: plans
        };
    }


    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get('active-plans')
    async getAllActivePlans() {
        const plans = await this.subscriptionService.findAllActivePlans();
        return {
            message: 'All active subscription plans fetched',
            data: plans
        };
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get('actual-active-subscriptions')
    async getAllActualActiveSubscriptions() {
        const subscriptions = await this.subscriptionService.findAllActualActiveSubscriptions();
        return {
            message: 'All actual active subscriptions fetched',
            data: subscriptions
        };
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get('actual-active-subscriptions/count')
    async getActualActiveSubscriptionsCount() {
        const count = await this.subscriptionService.getActualActiveSubscriptionsCount();
        return {
            message: 'Count of actual active subscriptions fetched',
            data: count
        };

    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get('free-and-trial-subscriptions')
    async getAllFreeAndTrialSubscriptions() {
        const subscriptions = await this.subscriptionService.findAllFreeAndTrialSubscriptions();
        return {
            message: 'All free and trial subscriptions fetched',
            data: subscriptions
        };
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get('free-and-trial-subscriptions/count')
    async getFreeAndTrialSubscriptionsCount() {
        const count = await this.subscriptionService.countFreeAndTrialSubscriptions();
        return {
            message: 'Count of free and trial subscriptions fetched',
            data: { count }
        };
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get('current-month-revenue')
    async getCurrentMonthRevenue() {
        const revenue = await this.subscriptionService.getCurrentMonthRevenue();
        return {
            message: 'Current month revenue fetched',
            data: { revenue }
        };
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get('revenue-over-time')
    async getRevenueOverTime(@Query('range') range: string) {
        const revenueData = await this.subscriptionService.getRevenueOverTime(range);
        return {
            message: 'Revenue data fetched',
            data: revenueData
        };
    }


    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Patch('plans/:id')
    async updatePlan(
        @Param('id') id: string,
        @Body() updateDto: UpdateSubscriptionPlanDto,
    ) {
        const data = await this.subscriptionService.updatePlan(id, updateDto);
        return { message: 'Subscription plan updated successfully', data };
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Delete('plans/:id/archive')
    async archivePlan(@Param('id') id: string) {
        return await this.subscriptionService.archivePlan(id);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Get('plans/archived')
    async getArchivedPlans() {
        const data = await this.subscriptionService.findArchivedPlans();
        return { message: 'Archived plans fetched', data };
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Patch('plans/:id/restore')
    async restorePlan(@Param('id') id: string) {
        return await this.subscriptionService.restorePlan(id);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Get('management')
    async getSubscriberManagement(
        @Query('page') page: number = 1,
        @Query('limit') limit: number = 10,
        @Query('search') search?: string,
        @Query('status') status?: string,
        @Query('plan_type') planType?: string,
    ) {
        const result = await this.subscriptionService.getSubscriberManagement(
            Number(page), Number(limit), search, status, planType,
        );
        return { message: 'Subscriber management data fetched', ...result };
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Get('dashboard-metrics')
    async getDashboardMetrics() {
        const data = await this.subscriptionService.getDashboardMetrics();
        return { message: 'Dashboard metrics fetched', data };
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Get('monthly-breakdown')
    async getMonthlyBreakdown(
        @Query('page') page: number = 1,
        @Query('limit') limit: number = 10,
        @Query('year') year?: number,
        @Query('plan_type') planType?: string,
    ) {
        const data = await this.subscriptionService.getMonthlyBreakdown(
            Number(page), Number(limit), year ? Number(year) : undefined, planType,
        );
        return { message: 'Monthly breakdown fetched', ...data };
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Post('update-subscription')
    async updateUserSubscription(@Body('userId') userId: string, @Body('planId') planId: string) {
        return await this.subscriptionService.updateUserSubscription(userId, planId);

    }

    @UseGuards(AuthGuard('jwt-access'))
    @Get('my-subscription')
    async getMySubscription(@User('sub') userId: string) {
        const data = await this.subscriptionService.getMySubscription(userId);
        return { message: 'Subscription fetched', data };
    }
}