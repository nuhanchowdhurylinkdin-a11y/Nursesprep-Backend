import { IsOptional, IsString, IsEnum, IsUUID } from 'class-validator';
import { Transform } from 'class-transformer';

export class UpdateProfileDto {
    @IsOptional()
    @IsString()
    fullName?: string;

    @IsOptional()
    @Transform(({ value }) => value === 'true' || value === true)
    is_2fa_enabled?: boolean;


    @IsOptional()
    @IsUUID()
    licenseId?: string;
}