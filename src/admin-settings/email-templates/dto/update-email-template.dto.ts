import { IsString, IsOptional, IsBoolean, IsNotEmpty, Length, MinLength } from 'class-validator';

export class UpdateEmailTemplateDto {
  @IsNotEmpty({ message: 'Subject is required' })
  @IsString({ message: 'Subject must be a string' })
  @Length(5, 255, { message: 'Subject must be between 5 and 255 characters' })
  subject: string;

  @IsNotEmpty({ message: 'HTML content is required' })
  @IsString({ message: 'HTML content must be a string' })
  @MinLength(10, { message: 'HTML content must be at least 10 characters' })
  htmlContent: string;

  @IsNotEmpty({ message: 'Text content is required' })
  @IsString({ message: 'Text content must be a string' })
  @MinLength(10, { message: 'Text content must be at least 10 characters' })
  textContent: string;

  @IsOptional()
  @IsString({ message: 'Description must be a string' })
  @Length(0, 500, { message: 'Description must not exceed 500 characters' })
  description?: string;

  @IsOptional()
  @IsBoolean({ message: 'isActive must be a boolean' })
  isActive?: boolean;
}
