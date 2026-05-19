import { IsUUID, IsNumber, IsString, IsOptional, IsPositive, IsEnum } from 'class-validator';
import { RefundStatus } from '../entity/refund.entity';

export class CreateRefundDto {
  @IsUUID()
  userId!: string;

  @IsUUID()
  @IsOptional()
  subscriptionId?: string;

  @IsNumber()
  @IsPositive()
  amount!: number;

  @IsString()
  reason!: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsString()
  @IsOptional()
  stripe_payment_intent_id?: string;
}

export class UpdateRefundStatusDto {
  @IsEnum(RefundStatus)
  status!: RefundStatus;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class RetryPaymentDto {
  @IsUUID()
  failedPaymentId!: string;

  @IsUUID()
  planId!: string;
}