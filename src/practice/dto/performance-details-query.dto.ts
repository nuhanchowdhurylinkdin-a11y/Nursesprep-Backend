import { IsIn, IsOptional } from 'class-validator';

export class PerformanceDetailsQueryDto {
    @IsOptional()
    @IsIn(['7d', '1m', '3m', '1y'])
    period?: '7d' | '1m' | '3m' | '1y' = '7d';
}
