import { IsArray, IsEnum, IsNumber, IsOptional, IsString, IsUUID } from "class-validator";
import { LicenseType } from "src/common/enums/license-type.enum";

export class CreateExamDto {

    @IsString()
    title!: string;

    @IsString()
    description!: string;

    @IsEnum(LicenseType)
    licenseType!: LicenseType;

    @IsUUID()
    @IsOptional()
    categoryId?: string; // Optional: If the exam is for a specific category

    @IsUUID()
    @IsOptional()
    topicId?: string; // Optional: If the exam is for a specific topic

    @IsNumber()
    totalQuestions!: number;

    @IsNumber()
    time_limit!: number; // Duration in minutes

    @IsNumber()
    passingScore!: number;

    @IsArray({ message: "The questionIds field must be an array." })
    @IsUUID("4", { each: true, message: "Each question ID must be a valid UUID." })
    questionIds!: string[];
}