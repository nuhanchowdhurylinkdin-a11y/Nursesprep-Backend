import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export class UpdateDailyGoalDto {
    @Type(() => Number)
    @IsInt()
    @Min(10)
    @Max(200)
    target_questions!: number;
}