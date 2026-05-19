import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export const QUESTION_PERFORMANCE_TIME_RANGES = [
    '7d',
    '30d',
    '90d',
    '6months',
    'year',
    'all',
] as const;

export type QuestionPerformanceTimeRange =
    (typeof QUESTION_PERFORMANCE_TIME_RANGES)[number];

export class QuestionPerformanceQueryDto {
    @IsOptional()
    @IsIn(QUESTION_PERFORMANCE_TIME_RANGES)
    timeRange?: QuestionPerformanceTimeRange = 'all';

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(100)
    limit?: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(500)
    minAttempts?: number;
}
