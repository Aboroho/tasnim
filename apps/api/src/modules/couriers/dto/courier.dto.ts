import { IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class BookCourierDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(480)
  note?: string;
}

export class BulkBookCourierDto {
  @IsArray()
  @IsUUID(undefined, { each: true })
  orderIds!: string[];
}

export class CourierBookingQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['PENDING', 'BOOKED', 'FAILED', 'IN_TRANSIT', 'DELIVERED', 'RETURNED', 'CANCELLED'])
  status?: 'PENDING' | 'BOOKED' | 'FAILED' | 'IN_TRANSIT' | 'DELIVERED' | 'RETURNED' | 'CANCELLED';

  @IsOptional()
  @IsUUID()
  orderId?: string;
}

export class BookPickupDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
