import { Module } from '@nestjs/common';
import { QuestionPerformanceController } from './question-performance.controller';
import { QuestionPerformanceService } from './question-performance.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PracticeSessionQuestion } from 'src/practice/entity/practice-session-question.entity';

@Module({
  imports: [TypeOrmModule.forFeature([PracticeSessionQuestion])],
  controllers: [QuestionPerformanceController],
  providers: [QuestionPerformanceService]
})
export class QuestionPerformanceModule {}
