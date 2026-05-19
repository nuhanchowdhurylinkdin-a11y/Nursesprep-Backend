import { Module } from '@nestjs/common';
import { StudentPerformanceController } from './student-performance.controller';
import { StudentPerformanceService } from './student-performance.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ExamResult } from 'src/exam/entity/exam-result.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ExamResult])],
  controllers: [StudentPerformanceController],
  providers: [StudentPerformanceService]
})
export class StudentPerformanceModule {}
