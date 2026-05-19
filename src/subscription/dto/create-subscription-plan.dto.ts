import { IsEnum, IsNumber, IsString, IsBoolean, Min, IsOptional, IsNotEmpty } from 'class-validator';
import { PlanInterval } from 'src/common/enums/plan-interval.enum';

export class CreateSubscriptionPlanDto {
    @IsString()
    name!: string;

    @IsNumber()
    @Min(0)
    price!: number;

    @IsEnum(PlanInterval)
    plan_type!: PlanInterval;

    @IsNumber()
    @Min(1)
    duration_days!: number;

    @IsBoolean()
    unlimited_practice_questions!: boolean;

    @IsBoolean()
    mock_exams_simulator!: boolean;

    @IsBoolean()
    full_study_library_access!: boolean;

    @IsBoolean()
    performance_analytics!: boolean;

    @IsString()
    @IsNotEmpty()
    description?: string;

    @IsString()
    @IsNotEmpty()
    discount_badge_text?: string;

    @IsString()
    @IsNotEmpty()
    stripe_price_id?: string;

    @IsOptional()
    @IsBoolean()
    is_active?: boolean;
}