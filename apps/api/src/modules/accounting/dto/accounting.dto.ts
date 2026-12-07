import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsEnum, IsInt, IsOptional, IsString, IsUUID, Matches,
  Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { AccountType, JournalSide } from '@prisma/client';

const MONEY = /^\d+(\.\d{1,2})?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const FIELD_PATH = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*){0,5}$/;

export class CreateAccountDto {
  @IsString() @Matches(/^[A-Z0-9._-]{2,40}$/)
  code!: string;

  @IsString() @MaxLength(150)
  name!: string;

  @IsEnum(AccountType)
  accountType!: AccountType;

  @IsOptional() @IsString() @MaxLength(500)
  description?: string;
}

export class CreateAccountingPeriodDto {
  @Type(() => Number) @IsInt() @Min(2000) @Max(2200)
  fiscalYearStart!: number;
}

export class ManualJournalLineDto {
  @IsUUID()
  accountId!: string;

  @IsString() @Matches(MONEY)
  debit!: string;

  @IsString() @Matches(MONEY)
  credit!: string;

  @IsOptional() @IsString() @MaxLength(500)
  memo?: string;

  @IsOptional() @IsUUID()
  storeId?: string;
}

export class CreateManualJournalDto {
  @IsString() @Matches(DATE)
  entryDate!: string;

  @IsString() @MaxLength(500)
  description!: string;

  @IsArray() @ArrayMinSize(2) @ValidateNested({ each: true }) @Type(() => ManualJournalLineDto)
  lines!: ManualJournalLineDto[];
}

export class CloseAccountingPeriodDto {
  @IsString() @MaxLength(1000)
  reason!: string;
}

export class ReverseJournalDto {
  @IsString() @MaxLength(1000)
  reason!: string;
}

export class PostingRuleLineDto {
  @IsUUID()
  accountId!: string;

  @IsString() @Matches(FIELD_PATH)
  amountField!: string;

  @IsEnum(JournalSide)
  side!: JournalSide;

  @IsOptional() @IsString() @MaxLength(500)
  memo?: string;
}

export class CreatePostingRuleDto {
  @IsString() @Matches(/^[A-Z][A-Z0-9_]{2,79}$/)
  eventType!: string;

  @IsString() @Matches(DATE)
  effectiveFrom!: string;

  @IsOptional() @IsString() @Matches(DATE)
  effectiveTo?: string;

  @IsString() @Matches(FIELD_PATH)
  entryDateField!: string;

  @IsArray() @ArrayMinSize(2) @ValidateNested({ each: true }) @Type(() => PostingRuleLineDto)
  lines!: PostingRuleLineDto[];
}
