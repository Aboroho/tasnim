import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class InventoryQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  storeId?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  lowStockOnly?: 'true' | 'false';

  @IsOptional()
  @IsIn(['true', 'false'])
  inStockOnly?: 'true' | 'false';
}

export class MovementQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  storeId?: string;

  @IsOptional()
  @IsUUID()
  variantId?: string;

  @IsOptional()
  @IsString()
  type?: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;
}

export class AdjustmentItemDto {
  @IsUUID()
  variantId!: string;

  @IsIn(['IN', 'OUT'])
  direction!: 'IN' | 'OUT';

  @IsInt()
  @Min(1)
  @Max(100000)
  quantity!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CreateAdjustmentDto {
  @IsIn(['COUNT_CORRECTION', 'DAMAGE', 'LOSS', 'FOUND', 'SAMPLE', 'OTHER'])
  reason!: 'COUNT_CORRECTION' | 'DAMAGE' | 'LOSS' | 'FOUND' | 'SAMPLE' | 'OTHER';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AdjustmentItemDto)
  items!: AdjustmentItemDto[];
}

export class TransferItemDto {
  @IsUUID()
  variantId!: string;

  @IsInt()
  @Min(1)
  @Max(100000)
  quantity!: number;
}

export class CreateTransferDto {
  @IsUUID()
  toStoreId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => TransferItemDto)
  items!: TransferItemDto[];
}

export class TransferQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['DRAFT', 'DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'])
  status?: 'DRAFT' | 'DISPATCHED' | 'IN_TRANSIT' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';

  @IsOptional()
  @IsIn(['inbound', 'outbound', 'all'])
  direction?: 'inbound' | 'outbound' | 'all';
}

export class ReceiveTransferItemDto {
  @IsUUID()
  transferItemId!: string;

  @IsInt()
  @Min(0)
  @Max(100000)
  receivedQty!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  discrepancyReason?: string;
}

export class ReceiveTransferDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReceiveTransferItemDto)
  items!: ReceiveTransferItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  discrepancyNotes?: string;
}

export class CancelTransferDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class DispatchTransferDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
