import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { RefreshToken } from 'src/auth/entity/refresh-token.entity';
import { Users } from './entities/users.entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CloudinaryProvider } from 'src/config/cloudinary.provider';
import { Subscription } from 'src/subscription/entity/subscription.entity';
import { Refund } from 'src/refund/entity/refund.entity';
import { License } from 'src/questions/entity/license.entity';
import { PracticeSession } from 'src/practice/entity/practice-session.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Users, RefreshToken, Subscription, Refund, License, PracticeSession])],
  controllers: [UsersController],
  providers: [UsersService, CloudinaryProvider],
  exports: [UsersService],
})
export class UsersModule {}
