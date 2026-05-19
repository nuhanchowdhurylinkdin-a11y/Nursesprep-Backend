import { IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import { LicenseType } from 'src/common/enums/license-type.enum';

export class CreateLibraryMaterialDto {
    @IsString()
    @IsNotEmpty()
    title!: string;

    @IsOptional()
    @IsString()
    description?: string;

    @IsEnum(LicenseType)
    license_type!: LicenseType;

    @IsUUID()
    category_id!: string;

    @IsUUID()
    topic_id!: string;
}
