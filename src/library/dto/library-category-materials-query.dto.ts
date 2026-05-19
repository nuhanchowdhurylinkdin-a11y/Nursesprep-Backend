import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class LibraryCategoryMaterialsQueryDto {
    @IsOptional()
    @IsIn(['all', 'saved', 'in_progress', 'unread'])
    tab?: 'all' | 'saved' | 'in_progress' | 'unread' = 'all';

    @IsOptional()
    @IsString()
    search?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number = 1;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(100)
    limit?: number = 10;
}
