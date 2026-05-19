export class UserListResponseDto {
	id: string;
	fullName: string;
	email: string;
	license_type: string;
	subscription_status: string;
	platform: string;
	lastActive: Date;
}

export class GetUsersDto {
	current_page: number;
	per_page: number;
	total_items: number;
	total_pages: number;
	data: UserListResponseDto[];
}
