import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

const MONEY = /^\d+(\.\d{1,2})?$/;

export class FetchSettlementDto {
  @IsString()
  @MaxLength(60)
  paymentId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  providerCode?: string;
}

export class ConfirmSettlementDto {
  @IsOptional()
  @IsBoolean()
  allowUnmatched?: boolean;
}

export class CorrectSettlementLineDto {
  @IsUUID()
  lineId!: string;

  @IsOptional()
  @IsUUID()
  orderId?: string;

  @IsOptional()
  @IsIn(['MATCHED', 'UNMATCHED', 'CONFLICT', 'IGNORED'])
  matchStatus?: 'MATCHED' | 'UNMATCHED' | 'CONFLICT' | 'IGNORED';

  @IsOptional()
  @IsString()
  @Matches(MONEY)
  collectedAmount?: string;

  @IsOptional()
  @IsString()
  @Matches(MONEY)
  deliveryCharge?: string;

  @IsOptional()
  @IsString()
  @Matches(MONEY)
  returnCharge?: string;

  @IsOptional()
  @IsString()
  @Matches(MONEY)
  otherDeduction?: string;

  @IsOptional()
  @IsString()
  @Matches(MONEY)
  netPayable?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  matchReason?: string;
}

export class CorrectSettlementDto {
  @IsString()
  @MaxLength(1000)
  reason!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CorrectSettlementLineDto)
  lines!: CorrectSettlementLineDto[];
}

export class IgnoreSettlementLineDto {
  @IsString()
  @MaxLength(1000)
  reason!: string;
}

export class SettlementQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['DRAFT', 'PREVIEWED', 'CONFIRMED', 'PARTIALLY_MATCHED', 'CORRECTED', 'FAILED'])
  status?: 'DRAFT' | 'PREVIEWED' | 'CONFIRMED' | 'PARTIALLY_MATCHED' | 'CORRECTED' | 'FAILED';
}
