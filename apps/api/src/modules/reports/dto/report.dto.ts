import { IsIn, IsOptional, IsString, Matches } from 'class-validator';

export class DateRangeQueryDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string;

  @IsOptional()
  @IsIn(['day', 'month'])
  groupBy?: 'day' | 'month';
}

export class SalesReportQueryDto extends DateRangeQueryDto {
  @IsOptional()
  @IsIn(['CHANNEL', 'PRODUCT', 'VARIANT', 'STATUS', 'PAYMENT_METHOD'])
  breakdown?: 'CHANNEL' | 'PRODUCT' | 'VARIANT' | 'STATUS' | 'PAYMENT_METHOD';
}

export class StockMovementReportQueryDto extends DateRangeQueryDto {
  @IsOptional()
  @IsString()
  movementType?: string;
}

export class ProductPerformanceQueryDto extends DateRangeQueryDto {
  @IsOptional()
  @IsIn(['DELIVERED', 'ORDERED'])
  basis?: 'DELIVERED' | 'ORDERED';
}
