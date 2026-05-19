import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class ChangeEmailDto {
    @IsNotEmpty()
    @IsEmail()
    newEmail!: string;

    @IsNotEmpty()
    @IsString()
    password!: string;
}