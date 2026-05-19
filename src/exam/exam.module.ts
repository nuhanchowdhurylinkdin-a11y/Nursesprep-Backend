import { Module } from '@nestjs/common';
import { ExamController } from './exam.controller';
import { ExamService } from './exam.service';
import { Exam } from './entity/exam.entity';
import { Question } from 'src/questions/entity/question.entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationModule } from 'src/notification/notification.module';
import { Users } from 'src/users/entities/users.entity';

@Module({
  imports: [
    NotificationModule,
    TypeOrmModule.forFeature([Exam, Question, Users]),
  ],
  controllers: [ExamController],
  providers: [ExamService]
})
export class ExamModule {}
