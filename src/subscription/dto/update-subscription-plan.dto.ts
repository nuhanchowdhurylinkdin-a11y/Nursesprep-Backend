import { IsEnum, IsNumber, IsString, IsBoolean, Min, IsOptional } from 'class-validator';
import { PlanInterval } from 'src/common/enums/plan-interval.enum';

export class UpdateSubscriptionPlanDto {
    @IsOptional()
    @IsString()
    name?: string;

    @IsOptional()
    @IsNumber()
    @Min(0)
    price?: number;

    @IsOptional()
    @IsEnum(PlanInterval)
    plan_type?: PlanInterval;

    @IsOptional()
    @IsNumber()
    @Min(1)
    duration_days?: number;

    @IsOptional()
    @IsBoolean()
    unlimited_practice_questions?: boolean;

    @IsOptional()
    @IsBoolean()
    mock_exams_simulator?: boolean;

    @IsOptional()
    @IsBoolean()
    full_study_library_access?: boolean;

    @IsOptional()
    @IsBoolean()
    performance_analytics?: boolean;

    @IsOptional()
    @IsString()
    description?: string;

    @IsOptional()
    @IsString()
    discount_badge_text?: string;

    @IsOptional()
    @IsBoolean()
    is_active?: boolean;
}
