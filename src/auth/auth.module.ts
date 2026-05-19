import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RefreshToken } from 'src/auth/entity/refresh-token.entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Users } from 'src/users/entities/users.entity';
import jwtAccessTokenConfig from 'src/config/jwt-access-token.config';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import jwtRefreshTokenConfig from 'src/config/jwt-refresh-token.config';
import { MailModule } from 'src/mail/mail.module';
import { PassportModule } from '@nestjs/passport';
import { JwtAccessTokenStrategy } from 'src/common/strategy/jwt-acess-token.strategy';
import { JwtRefreshTokenStrategy } from 'src/common/strategy/jwt-refresh-token.strategy';
import { CacheModule } from '@nestjs/cache-manager';
import { Subscription } from 'src/subscription/entity/subscription.entity';
import { SubscriptionPlan } from 'src/subscription/entity/subscription-plan.entity';
import { AppSettingsModule } from 'src/admin-settings/app-settings/app-settings.module';
import { EmailTemplatesModule } from 'src/admin-settings/email-templates/email-templates.module';
import { License } from 'src/questions/entity/license.entity';

@Module({
  controllers: [AuthController],
  providers: [AuthService,  JwtAccessTokenStrategy, JwtRefreshTokenStrategy],
  imports: [

    CacheModule.register(),

    TypeOrmModule.forFeature([Users, RefreshToken, Subscription, SubscriptionPlan, License]),

    AppSettingsModule,
    EmailTemplatesModule,

    PassportModule,
    // Register JWT module with async configuration for access tokens
    JwtModule.registerAsync(jwtAccessTokenConfig.asProvider()),
    // Load JWT access token configuration globally
    ConfigModule.forFeature(jwtAccessTokenConfig),
    // Load JWT refresh token configuration globally
    ConfigModule.forFeature(jwtRefreshTokenConfig),
    // Import mail service for sending OTP emails
    MailModule],

    exports: [AuthService]
})
export class AuthModule { }
