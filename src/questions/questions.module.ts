import { Module } from '@nestjs/common';
import { QuestionsController } from './questions.controller';
import { QuestionsService } from './questions.service';
import { Question } from './entity/question.entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UploadProgressGateway } from './upload-progress.gateway';
import { Topic } from './entity/topic.entity';
import { Category } from './entity/category.entity';
import { Difficulty } from './entity/difficulty.entity';
import { License } from './entity/license.entity';
import { BullModule } from '@nestjs/bullmq';
import { QuestionsProcessor } from './questions.processor';

@Module({
  imports: [
    TypeOrmModule.forFeature([Question, Category, Topic, Difficulty, License]),
    BullModule.registerQueue({
      name: 'csv-upload-queue',
    }),],
  controllers: [QuestionsController],
  providers: [QuestionsService, UploadProgressGateway, QuestionsProcessor]
})
export class QuestionsModule { }
