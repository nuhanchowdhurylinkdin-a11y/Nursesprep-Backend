import { IsEmail, IsNotEmpty, IsStrongPassword, MinLength } from "class-validator";

export class LoginDto {

    @IsEmail()
    @IsNotEmpty()
    email!: string;

    @IsNotEmpty()
    @IsStrongPassword()
    @IsNotEmpty()
    @MinLength(6)
    password!: string;
}