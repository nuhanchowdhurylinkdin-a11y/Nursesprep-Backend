import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminUserManageController } from './admin-user-manage.controller';
import { AdminUserManageService } from './admin-user-manage.service';
import { Users } from 'src/users/entities/users.entity';
import { Subscription } from 'src/subscription/entity/subscription.entity';
import { ExamResult } from 'src/exam/entity/exam-result.entity';
import { Exam } from 'src/exam/entity/exam.entity';
import { PracticeSession } from 'src/practice/entity/practice-session.entity';
import { RefreshToken } from 'src/auth/entity/refresh-token.entity';
import { SubscriptionPlan } from 'src/subscription/entity/subscription-plan.entity';
import { MailService } from 'src/mail/mail.service';

@Module({
  imports: [TypeOrmModule.forFeature([Users, Subscription, SubscriptionPlan, ExamResult, Exam, PracticeSession, RefreshToken])],
  controllers: [AdminUserManageController],
  providers: [AdminUserManageService, MailService],
})
export class AdminUserManageModule {}
