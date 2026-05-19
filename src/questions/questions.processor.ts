import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { QuestionsService } from './questions.service';

@Processor('csv-upload-queue')
export class QuestionsProcessor extends WorkerHost {
    private readonly logger = new Logger(QuestionsProcessor.name);

    constructor(private readonly questionService: QuestionsService) {
        super();
    }

    async process(job: Job<any, any, string>): Promise<any> {
        const { filePath, userId } = job.data;
        this.logger.log(`Processing CSV job ${job.id} for user ${userId}`);
        try {
            const result = await this.questionService.processLargeCsv(filePath, userId);
            this.logger.log(`CSV job ${job.id} completed successfully`);
            return result;
        } catch (error: any) {
            this.logger.error(`CSV Job ${job.id} failed: ${error.message}`, error.stack);
            throw new Error(`CSV Job ${job.id} failed: ${error.message}`);
        }
    }
}