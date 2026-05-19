import { IsNotEmpty, IsString } from 'class-validator';

export class AppleAuthDto {
    @IsString()
    @IsNotEmpty()
    idToken: string;
}
