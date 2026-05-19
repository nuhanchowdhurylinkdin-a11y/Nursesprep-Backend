import { IsOptional, IsUUID } from 'class-validator';

export class LibraryUserHomeQueryDto {
    @IsOptional()
    @IsUUID()
    category_id?: string;
}
