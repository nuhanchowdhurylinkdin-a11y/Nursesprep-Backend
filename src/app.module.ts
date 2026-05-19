import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import databaseConfig from './config/database.config';
import { Users } from './users/entities/users.entity';
import { RefreshToken } from './auth/entity/refresh-token.entity';
import redisConfig from './config/redis.config';
import mailConfig from './config/mail.config';
import { RedisModule, RedisModuleOptions } from '@songkeys/nestjs-redis';
import { MailModule } from './mail/mail.module';
import { SubscriptionModule } from './subscription/subscription.module';
import { Subscription } from './subscription/entity/subscription.entity';
import { SubscriptionPlan } from './subscription/entity/subscription-plan.entity';
import { QuestionsModule } from './questions/questions.module';
import { Question } from './questions/entity/question.entity';
import { Topic } from './questions/entity/topic.entity';
import { Category } from './questions/entity/category.entity';
import { Difficulty } from './questions/entity/difficulty.entity';
import { LibraryModule } from './library/library.module';
import { LibraryBookmark } from './library/entity/library-bookmark.entity';
import { LibraryMaterial } from './library/entity/library-material.entity';
import { LibrarySearchHistory } from './library/entity/library-search-history.entity';
import { LibraryVersion } from './library/entity/library-version.entity';
import { LibraryEvent } from './library/entity/library-event.entity';
import { ExamModule } from './exam/exam.module';
import { License } from './questions/entity/license.entity';
import { Exam } from './exam/entity/exam.entity';
import { ExamResult } from './exam/entity/exam-result.entity';
import { BullModule } from '@nestjs/bullmq';
import { PracticeModule } from './practice/practice.module';
import { PracticeSession } from './practice/entity/practice-session.entity';
import { PracticeSessionQuestion } from './practice/entity/practice-session-question.entity';
import { AdminSettingsModule } from './admin-settings/admin-settings.module';
import { AppSetting } from './admin-settings/app-settings/entity/app-setting.entity';
import { LegalDocument } from './admin-settings/legal-privacy/entity/legal-document.entity';
import { EmailTemplate } from './admin-settings/email-templates/entity/email-template.entity';
import { UserActivityInterceptor } from './common/interceptors/user-activity.interceptor';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { AdminUserManageModule } from './admin-user-manage/admin-user-manage.module';
import { AdminReportModule } from './admin-report/admin-report.module';
import { RefundModule } from './refund/refund.module';
import stripeConfig from './config/stripe.config';
import firebaseConfig from './config/firebase.config';
import { Refund } from './refund/entity/refund.entity';
import { FailedPayment } from './refund/entity/failed-payment.entity';
import { NotificationModule } from './notification/notification.module';
import { Notification } from './notification/entity/notification.entity';
import { ScheduleModule } from '@nestjs/schedule';



@Module({
  imports: [
    TypeOrmModule.forFeature([Users]),
    AuthModule,
    UsersModule,
    MailModule,
    ConfigModule.forRoot({
      isGlobal: true,
      load: [databaseConfig, redisConfig, mailConfig, stripeConfig, firebaseConfig],
    }),

    // Redis Initialization
    RedisModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService): RedisModuleOptions => {
        const redisOptions = configService.get<RedisModuleOptions>('redis');

        if (!redisOptions) {
          throw new Error('Redis configuration is missing!');
        }

        return redisOptions;
      },
    }),

    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get('redis.config.host'), 
          port: config.get('redis.config.port'),  
        },
      }),
    }),

    // TypeORM Initialization
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService): TypeOrmModuleOptions => {
        const dbConfig = configService.get('database');
        return {
          type: 'postgres',
          host: dbConfig.host,
          port: dbConfig.port,
          username: dbConfig.username,
          password: dbConfig.password,
          database: dbConfig.database,
          ssl: false,
          // type: 'mysql',
          // host: dbConfig.host,
          // port: dbConfig.port,
          // username: dbConfig.username,
          // password: dbConfig.password,
          // database: dbConfig.database,
          entities: [
            Users,
            RefreshToken,
            Subscription,
            SubscriptionPlan,
            Question,
            Category,
            Topic,
            Difficulty,
            LibraryMaterial,
            LibraryBookmark,
            LibrarySearchHistory,
            LibraryVersion,
            LibraryEvent,
            License,
            Exam,
            PracticeSession,
            PracticeSessionQuestion,
            ExamResult,
            AppSetting,
            LegalDocument,
            EmailTemplate,
            Refund,
            FailedPayment,
            Notification
          ],
          synchronize: true,
          logging: true,
        };
      },
    }),

    ScheduleModule.forRoot(),
    SubscriptionModule,

    QuestionsModule,

    LibraryModule,
    ExamModule,
    PracticeModule,
    AdminSettingsModule,
    AdminUserManageModule,
    AdminReportModule,
    RefundModule,
    PracticeModule,
    NotificationModule,
  ],

  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: UserActivityInterceptor,
    },
  ],
})
export class AppModule { }