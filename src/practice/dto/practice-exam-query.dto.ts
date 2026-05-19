import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { PracticeMode } from '../enums/practice-mode.enum';

export class PracticeExamQueryDto {
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number = 1;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(100)
    limit?: number = 10;

    @IsOptional()
    @IsUUID()
    category_id?: string;

    @IsOptional()
    @IsUUID()
    topic_id?: string;

    @IsOptional()
    @IsUUID()
    difficulty_id?: string;

    @IsOptional()
    @IsEnum(PracticeMode)
    mode?: PracticeMode;
}
