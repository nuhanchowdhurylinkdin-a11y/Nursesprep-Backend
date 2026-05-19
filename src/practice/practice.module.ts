import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Exam } from 'src/exam/entity/exam.entity';
import { ExamResult } from 'src/exam/entity/exam-result.entity';
import { Category } from 'src/questions/entity/category.entity';
import { Difficulty } from 'src/questions/entity/difficulty.entity';
import { License } from 'src/questions/entity/license.entity';
import { Question } from 'src/questions/entity/question.entity';
import { Topic } from 'src/questions/entity/topic.entity';
import { Users } from 'src/users/entities/users.entity';
import { PracticeController } from './practice.controller';
import { PracticeService } from './practice.service';
import { PracticeSessionQuestion } from './entity/practice-session-question.entity';
import { PracticeSession } from './entity/practice-session.entity';
import { NotificationModule } from 'src/notification/notification.module';

@Module({
    imports: [
        NotificationModule,
        TypeOrmModule.forFeature([
            PracticeSession,
            PracticeSessionQuestion,
            Question,
            Exam,
            ExamResult,
            Category,
            Topic,
            Difficulty,
            License,
            Users,
        ]),
    ],
    controllers: [PracticeController],
    providers: [PracticeService],
})
export class PracticeModule { }
