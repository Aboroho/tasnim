import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export const MAX_PAGE_SIZE = 200;

export class PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  pageSize: number = 20;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  sortBy?: string;

  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortDir: 'asc' | 'desc' = 'desc';
}

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export class PaginatedResult<T> {
  readonly __paginated = true;
  constructor(
    public readonly items: T[],
    public readonly meta: PageMeta,
  ) {}
}

export function paginate<T>(items: T[], total: number, page: number, pageSize: number): PaginatedResult<T> {
  return new PaginatedResult(items, {
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  });
}

export function pageArgs(query: PaginationQueryDto): { skip: number; take: number } {
  const pageSize = Math.min(query.pageSize ?? 20, MAX_PAGE_SIZE);
  return { skip: ((query.page ?? 1) - 1) * pageSize, take: pageSize };
}

export function orderBy<T extends string>(
  sortBy: string | undefined,
  sortDir: 'asc' | 'desc' | undefined,
  allowed: readonly T[],
  fallback: T,
): Record<T, 'asc' | 'desc'> {
  const field = allowed.includes(sortBy as T) ? (sortBy as T) : fallback;
  return { [field]: sortDir === 'asc' ? 'asc' : 'desc' } as Record<T, 'asc' | 'desc'>;
}
