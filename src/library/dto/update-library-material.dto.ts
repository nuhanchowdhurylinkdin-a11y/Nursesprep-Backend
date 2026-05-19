import { IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';
import { LicenseType } from 'src/common/enums/license-type.enum';

export class UpdateLibraryMaterialDto {
    @IsOptional()
    @IsString()
    title?: string;

    @IsOptional()
    @IsString()
    description?: string;

    @IsOptional()
    @IsEnum(LicenseType)
    license_type?: LicenseType;

    @IsOptional()
    @IsUUID()
    category_id?: string;

    @IsOptional()
    @IsUUID()
    topic_id?: string;
}
