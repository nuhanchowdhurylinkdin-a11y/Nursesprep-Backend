import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';

export class UsersFilterDto {
	@IsOptional()
	@IsString()
	search?: string;

	@IsOptional()
	@IsString()
	license?: string;

	@IsOptional()
	@IsString()
	subscription?: string;

	@IsOptional()
	@IsString()
	plan?: string;

	@IsOptional()
	@IsString()
	platform?: string;

	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	page?: number = 1;

	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	limit?: number = 5;
}
