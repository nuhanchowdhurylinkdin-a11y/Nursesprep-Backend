import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { LicenseType } from 'src/common/enums/license-type.enum';
import { PracticeMode } from '../enums/practice-mode.enum';

export class StartPracticeSessionDto {
    @IsEnum(PracticeMode)
    mode!: PracticeMode;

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
    @IsUUID()
    exam_id?: string;

    @IsEnum(LicenseType)
    license_type?: LicenseType;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(150)
    question_count?: number;

    @IsOptional()
    @IsBoolean()
    randomize?: boolean;
}
