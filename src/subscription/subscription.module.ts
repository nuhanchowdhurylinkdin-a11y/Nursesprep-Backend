import { forwardRef, Module } from '@nestjs/common';
import { SubscriptionController } from './subscription.controller';
import { SubscriptionService } from './subscription.service';
import { Users } from 'src/users/entities/users.entity';
import { Subscription } from './entity/subscription.entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SubscriptionPlan } from './entity/subscription-plan.entity';
import { RefreshToken } from 'src/auth/entity/refresh-token.entity';
import { EmailTemplatesModule } from 'src/admin-settings/email-templates/email-templates.module';
import { RefundModule } from 'src/refund/refund.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Users, Subscription, SubscriptionPlan, RefreshToken]),
    EmailTemplatesModule,
    forwardRef(() => RefundModule),
  ],
  controllers: [SubscriptionController],
  providers: [SubscriptionService],
  exports: [SubscriptionService],
})
export class SubscriptionModule { }
