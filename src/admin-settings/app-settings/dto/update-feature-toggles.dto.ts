import { IsBoolean, IsOptional } from 'class-validator';

export class UpdateFeatureTogglesDto {
  @IsOptional()
  @IsBoolean()
  maintenance_mode?: boolean;

  @IsOptional()
  @IsBoolean()
  enable_new_registrations?: boolean;

  @IsOptional()
  @IsBoolean()
  global_discount_banner?: boolean;
}
