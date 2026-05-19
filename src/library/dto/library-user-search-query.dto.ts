import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class LibraryUserSearchQueryDto {
    @IsOptional()
    @IsString()
    query?: string;

    @IsOptional()
    @IsIn(['all', 'topics', 'guides', 'questions'])
    tab?: 'all' | 'topics' | 'guides' | 'questions' = 'all';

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
