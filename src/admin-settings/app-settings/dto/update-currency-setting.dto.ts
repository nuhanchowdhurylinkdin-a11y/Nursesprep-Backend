import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class UpdateCurrencySettingDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  default_currency!: string;
}
