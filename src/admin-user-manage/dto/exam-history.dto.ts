export class ExamHistoryItemDto {
	exam_name: string;
	date_taken: string;
	score: string;
	result: string;
}

export class ExamHistoryDto {
	data: ExamHistoryItemDto[];
}
