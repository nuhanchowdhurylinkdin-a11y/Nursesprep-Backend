import { forwardRef, Module } from '@nestjs/common';
import { RefundController } from './refund.controller';
import { RefundService } from './refund.service';
import { Refund } from './entity/refund.entity';
import { FailedPayment } from './entity/failed-payment.entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmailTemplatesModule } from 'src/admin-settings/email-templates/email-templates.module';
import { MailModule } from 'src/mail/mail.module';
import { RefreshToken } from 'src/auth/entity/refresh-token.entity';
import { SubscriptionPlan } from 'src/subscription/entity/subscription-plan.entity';
import { Subscription } from 'src/subscription/entity/subscription.entity';
import { Users } from 'src/users/entities/users.entity';
import { SubscriptionModule } from 'src/subscription/subscription.module';

@Module({
  controllers: [RefundController],
  providers: [RefundService,],
  imports: [
    TypeOrmModule.forFeature([
      Refund,
      FailedPayment,
      Users,
      Subscription,
      SubscriptionPlan,
      RefreshToken,
    ]),
    MailModule,
    EmailTemplatesModule,
    forwardRef(() => SubscriptionModule),
  ],
  exports: [RefundService],
})
export class RefundModule {}
