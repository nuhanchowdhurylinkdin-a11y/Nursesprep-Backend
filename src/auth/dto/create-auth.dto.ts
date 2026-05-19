import { IsEmail, IsEnum, IsNotEmpty, IsString, IsStrongPassword, MinLength } from "class-validator";
import { LicenseType } from "../../common/enums/license-type.enum";
import { Role } from "src/common/enums/role.enum";
import { PlatformType } from "src/common/enums/platform-type.enum";

export class CreateAuthDto {
    @IsString()
    @IsNotEmpty()
    fullName!: string;

    @IsEmail()
    @IsNotEmpty()
    email!: string;

    @IsString()
    @IsStrongPassword()
    @IsNotEmpty()
    @MinLength(6)
    password!: string;

    @IsString()
    @IsNotEmpty()
    reTypePassword!: string;

    @IsEnum(LicenseType, {
        message: 'License type must be either RN or LPN',
    })
    @IsNotEmpty()
    license_type!: LicenseType;

    @IsEnum(PlatformType, {
        message: 'Platform must be either web, ios, or android',
    })
    @IsNotEmpty()
    platform!: PlatformType;
}