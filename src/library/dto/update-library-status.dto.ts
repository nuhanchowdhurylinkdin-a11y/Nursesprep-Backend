import { IsBoolean } from 'class-validator';

export class UpdateLibraryStatusDto {
    @IsBoolean()
    is_active!: boolean;
}
