// dto/update-question.dto.ts
import { IsArray, IsBoolean, IsOptional, IsString, IsUUID } from 'class-validator';

export class UpdateQuestionDto {
    @IsOptional() @IsString()
    question_text?: string;

    @IsOptional() @IsString()
    question_type?: string;

    @IsOptional() @IsString()
    option_a?: string;

    @IsOptional() @IsString()
    option_b?: string;

    @IsOptional() @IsString()
    option_c?: string;

    @IsOptional() @IsString()
    option_d?: string;

    @IsOptional() @IsArray()
    correct_answers?: string[];

    @IsOptional() @IsString()
    explanation_main?: string;

    @IsOptional() @IsString()
    rationale_a?: string;

    @IsOptional() @IsString()
    rationale_b?: string;

    @IsOptional() @IsString()
    rationale_c?: string;

    @IsOptional() @IsString()
    rationale_d?: string;

    @IsOptional() @IsBoolean()
    status?: boolean;

    @IsOptional() @IsUUID()
    categoryId?: string;

    @IsOptional() @IsUUID()
    topicId?: string;

    @IsOptional() @IsUUID()
    difficultyId?: string;

    @IsOptional() @IsUUID()
    licenseId?: string;
}