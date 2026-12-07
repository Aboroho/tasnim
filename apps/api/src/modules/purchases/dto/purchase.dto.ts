import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class PurchaseItemInputDto {
  @IsUUID()
  variantId!: string;

  @IsInt()
  @Min(1)
  @Max(100000)
  quantity!: number;

  @IsString()
  @Matches(/^\d+(\.\d{1,6})?$/, { message: 'Unit cost must have at most 6 decimals' })
  unitCost!: string;
}

export class CostAllocationInputDto {
  @IsUUID()
  variantId!: string;

  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  amount!: string;
}

export class AdditionalCostInputDto {
  @IsIn(['FREIGHT', 'CUSTOMS', 'PACKAGING', 'COURIER', 'OTHER'])
  type!: 'FREIGHT' | 'CUSTOMS' | 'PACKAGING' | 'COURIER' | 'OTHER';

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  amount!: string;

  @IsOptional()
  @IsIn(['EXTENDED_VALUE', 'QUANTITY', 'EQUAL', 'DIRECT'])
  allocationBasis?: 'EXTENDED_VALUE' | 'QUANTITY' | 'EQUAL' | 'DIRECT';

  @IsOptional()
  @IsBoolean()
  isInventoryCost?: boolean;

  @IsOptional()
  @IsBoolean()
  approved?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CostAllocationInputDto)
  allocations?: CostAllocationInputDto[];
}

export class CreatePurchaseDto {
  @IsUUID()
  supplierId!: string;

  @IsString()
  purchaseDate!: string;

  @IsOptional()
  @IsString()
  expectedDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PurchaseItemInputDto)
  items!: PurchaseItemInputDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdditionalCostInputDto)
  additionalCosts?: AdditionalCostInputDto[];
}

export class UpdatePurchaseDto {
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @IsOptional()
  @IsString()
  purchaseDate?: string;

  @IsOptional()
  @IsString()
  expectedDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PurchaseItemInputDto)
  items?: PurchaseItemInputDto[];
}

export class ReceiveItemDto {
  @IsUUID()
  purchaseItemId!: string;

  @IsInt()
  @Min(0)
  @Max(100000)
  receivedQty!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  damagedQty?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  rejectedQty?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class ReceivePurchaseDto {
  @IsOptional()
  @IsString()
  receivedAt?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReceiveItemDto)
  items!: ReceiveItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  inspectionNotes?: string;
}

export class PurchaseQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['DRAFT', 'CONFIRMED', 'PARTIALLY_RECEIVED', 'FULLY_RECEIVED', 'COMPLETED', 'CANCELLED'])
  status?: 'DRAFT' | 'CONFIRMED' | 'PARTIALLY_RECEIVED' | 'FULLY_RECEIVED' | 'COMPLETED' | 'CANCELLED';

  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;
}

export class CancelPurchaseDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ApproveCostDto {
  @IsBoolean()
  approved!: boolean;
}
