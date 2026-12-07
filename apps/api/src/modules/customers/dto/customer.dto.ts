import { IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class CreateCustomerDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name!: string;

  @IsString()
  @Matches(/^(\+?88)?01[3-9]\d{8}$/, { message: 'Enter a valid Bangladeshi phone number' })
  phone!: string;

  @IsOptional()
  @IsString()
  @Matches(/^(\+?88)?01[3-9]\d{8}$/, { message: 'Enter a valid Bangladeshi phone number' })
  altPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateCustomerDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @Matches(/^(\+?88)?01[3-9]\d{8}$/)
  phone?: string;

  @IsOptional()
  @IsString()
  @Matches(/^(\+?88)?01[3-9]\d{8}$/)
  altPhone?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CustomerQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  activeOnly?: string;
}
