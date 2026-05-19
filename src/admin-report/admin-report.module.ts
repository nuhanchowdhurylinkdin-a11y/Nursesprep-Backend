import { Module } from '@nestjs/common';
import { StudentPerformanceModule } from './student-performance/student-performance.module';
import { QuestionPerformanceModule } from './question-performance/question-performance.module';

@Module({
  imports: [StudentPerformanceModule, QuestionPerformanceModule]
})
export class AdminReportModule {}
