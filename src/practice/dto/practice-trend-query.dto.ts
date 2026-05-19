import { IsIn, IsOptional } from 'class-validator';

export class PracticeTrendQueryDto {
    @IsOptional()
    @IsIn(['30d', '90d'])
    period?: '30d' | '90d' = '30d';
}
