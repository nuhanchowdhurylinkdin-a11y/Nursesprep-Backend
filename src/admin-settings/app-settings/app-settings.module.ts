import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Subscription } from 'src/subscription/entity/subscription.entity';
import { SubscriptionPlan } from 'src/subscription/entity/subscription-plan.entity';
import { AppSettingsController } from './app-settings.controller';
import { AppSettingsService } from './app-settings.service';
import { AppSetting } from './entity/app-setting.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AppSetting, SubscriptionPlan, Subscription])],
  controllers: [AppSettingsController],
  providers: [AppSettingsService],
  exports: [AppSettingsService],
})
export class AppSettingsModule {}
