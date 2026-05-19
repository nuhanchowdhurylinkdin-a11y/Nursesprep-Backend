import { IsInt, Min } from 'class-validator';

export class UpdateTrialManagementDto {
  @IsInt()
  @Min(1)
  trial_length_days!: number;
}
