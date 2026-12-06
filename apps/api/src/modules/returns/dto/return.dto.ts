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
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class CreateReturnItemDto {
  @IsUUID()
  orderItemId!: string;

  @IsInt()
  @Min(1)
  @Max(10000)
  expectedQty!: number;
}

export class CreateReturnDto {
  @IsUUID()
  orderId!: string;

  @IsIn(['CUSTOMER_REFUSED', 'WRONG_SIZE', 'WRONG_ITEM', 'DAMAGED', 'NOT_AS_DESCRIBED', 'COURIER_RETURN', 'OTHER'])
  reason!:
    | 'CUSTOMER_REFUSED'
    | 'WRONG_SIZE'
    | 'WRONG_ITEM'
    | 'DAMAGED'
    | 'NOT_AS_DESCRIBED'
    | 'COURIER_RETURN'
    | 'OTHER';

  @IsOptional()
  @IsIn(['COURIER', 'CUSTOMER', 'OTHER'])
  source?: 'COURIER' | 'CUSTOMER' | 'OTHER';

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateReturnItemDto)
  items!: CreateReturnItemDto[];
}

export class ReceiveReturnItemDto {
  @IsUUID()
  returnItemId!: string;

  @IsInt()
  @Min(0)
  @Max(10000)
  receivedQty!: number;
}

export class ReceiveReturnDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReceiveReturnItemDto)
  items!: ReceiveReturnItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsString()
  receivedAt?: string;
}

export class InspectReturnItemDto {
  @IsUUID()
  returnItemId!: string;

  @IsInt()
  @Min(0)
  @Max(10000)
  acceptedQty!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  rejectedQty?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  damagedQty?: number;

  @IsOptional()
  @IsIn(['SELLABLE', 'DAMAGED', 'UNSELLABLE'])
  condition?: 'SELLABLE' | 'DAMAGED' | 'UNSELLABLE';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class InspectReturnDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => InspectReturnItemDto)
  items!: InspectReturnItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class ReturnQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['REQUESTED', 'EXPECTED', 'RECEIVED', 'INSPECTED', 'ACCEPTED', 'REJECTED', 'CLOSED', 'CANCELLED'])
  status?:
    | 'REQUESTED'
    | 'EXPECTED'
    | 'RECEIVED'
    | 'INSPECTED'
    | 'ACCEPTED'
    | 'REJECTED'
    | 'CLOSED'
    | 'CANCELLED';

  @IsOptional()
  @IsUUID()
  orderId?: string;
}

export class CancelReturnDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason?: string;
}
