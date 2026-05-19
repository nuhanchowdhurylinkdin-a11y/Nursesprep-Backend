import { ArrayNotEmpty, IsArray, IsString } from 'class-validator';

export class SavePracticeAnswerDto {
    @IsArray()
    @ArrayNotEmpty()
    @IsString({ each: true })
    selected_answers!: string[];
}
