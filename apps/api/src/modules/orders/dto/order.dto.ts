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
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export const PHONE_PATTERN = /^(\+?88)?01[3-9]\d{8}$/;

export class OrderItemInputDto {
  @IsUUID()
  variantId!: string;

  @IsInt()
  @Min(1)
  @Max(10000)
  quantity!: number;

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: 'Unit price must have at most 2 decimals' })
  unitPrice?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: 'Line discount must have at most 2 decimals' })
  lineDiscount?: string;
}

export class CreateOrderDto {
  @IsOptional()
  @IsUUID()
  customerId?: string | null;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  customerName!: string;

  @IsString()
  @Matches(PHONE_PATTERN, { message: 'Enter a valid Bangladeshi phone number' })
  customerPhone!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(500)
  customerAddress!: string;

  @IsUUID()
  channelId!: string;

  @IsOptional()
  @IsString()
  orderDate?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items!: OrderItemInputDto[];

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  orderDiscount?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  shippingCharge?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  packagingCharge?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  paidAmount?: string;

  @IsOptional()
  @IsIn(['COD', 'CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK'])
  paymentMethod?: 'COD' | 'CASH' | 'BKASH' | 'NAGAD' | 'CARD' | 'BANK';

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;
}

export class UpdateOrderDto {
  @IsOptional()
  @IsUUID()
  customerId?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  customerName?: string;

  @IsOptional()
  @IsString()
  @Matches(PHONE_PATTERN)
  customerPhone?: string;

  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  customerAddress?: string;

  @IsOptional()
  @IsUUID()
  channelId?: string;

  @IsOptional()
  @IsString()
  orderDate?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items?: OrderItemInputDto[];

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  orderDiscount?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  shippingCharge?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  packagingCharge?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  paidAmount?: string;

  @IsOptional()
  @IsIn(['COD', 'CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK'])
  paymentMethod?: 'COD' | 'CASH' | 'BKASH' | 'NAGAD' | 'CARD' | 'BANK';

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class OrderQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  storeId?: string;

  @IsOptional()
  @IsIn(['PENDING', 'CONFIRMED', 'ON_HOLD', 'DISPATCHED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'RETURNED', 'CANCELLED'])
  status?:
    | 'PENDING'
    | 'CONFIRMED'
    | 'ON_HOLD'
    | 'DISPATCHED'
    | 'PARTIALLY_DELIVERED'
    | 'DELIVERED'
    | 'RETURNED'
    | 'CANCELLED';

  @IsOptional()
  @IsUUID()
  channelId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsString()
  courierStatus?: string;

  @IsOptional()
  @IsIn(['UNSETTLED', 'PENDING', 'SETTLED', 'PARTIAL', 'CORRECTED'])
  settlementStatus?: 'UNSETTLED' | 'PENDING' | 'SETTLED' | 'PARTIAL' | 'CORRECTED';

  @IsOptional()
  @IsIn(['true', 'false'])
  unsettledOnly?: string;
}

export class ChangeOrderStatusDto {
  @IsIn(['PENDING', 'CONFIRMED', 'ON_HOLD', 'DISPATCHED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'RETURNED', 'CANCELLED'])
  status!:
    | 'PENDING'
    | 'CONFIRMED'
    | 'ON_HOLD'
    | 'DISPATCHED'
    | 'PARTIALLY_DELIVERED'
    | 'DELIVERED'
    | 'RETURNED'
    | 'CANCELLED';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CancelOrderDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class DispatchOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class DeliveryOutcomeItemDto {
  @IsUUID()
  orderItemId!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  deliveredQty?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  returnedQty?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  refusedQty?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  damagedQty?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  lostQty?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class RecordDeliveryDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => DeliveryOutcomeItemDto)
  items!: DeliveryOutcomeItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsOptional()
  @IsString()
  occurredAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  courierStatus?: string;
}

export class OrderNoteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body!: string;

  @IsOptional()
  @IsBoolean()
  isInternal?: boolean;
}

export class BulkOrderRowDto extends CreateOrderDto {}

export class BulkOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderDto)
  orders!: CreateOrderDto[];
}
