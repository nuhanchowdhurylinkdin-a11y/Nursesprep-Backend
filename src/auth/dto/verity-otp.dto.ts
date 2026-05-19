import { IsEmail, IsEmpty, IsNotEmpty, IsString } from "class-validator";

export class VerityOtpDto {
    @IsEmail()
    @IsNotEmpty()
    email!: string;

    @IsString()
    @IsNotEmpty()
    otp!: string;
}