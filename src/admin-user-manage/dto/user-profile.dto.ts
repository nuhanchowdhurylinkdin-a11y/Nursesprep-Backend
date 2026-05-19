export class PaymentStatusDto {
	last_payment: string;
	last_payment_date: string;
	next_billing_date: string;
	payment_method: string;
}

export class AccountDetailsDto {
	license_type: string;
	platform: string;
	subscription_status: string;
}

export class UserProfileDto {
	id: string;
	fullName: string;
	email: string;
	member_since: string;
	account_details: AccountDetailsDto;
	payment_status: PaymentStatusDto;
}
