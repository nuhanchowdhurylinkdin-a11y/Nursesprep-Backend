import { IsEmail, IsNotEmpty, IsStrongPassword } from "class-validator";

export class ResetPasswordDto {
    @IsEmail()
    @IsNotEmpty()
    email!: string;

    @IsNotEmpty()
    @IsStrongPassword()
    newPassword!: string;

    @IsNotEmpty()
    @IsStrongPassword()
    confirmPassword!: string;
}