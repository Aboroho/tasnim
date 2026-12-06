import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { IsIn, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import { StoreContextService } from '../../common/services/store-context.service';
import { orderBy, pageArgs, paginate, PaginationQueryDto } from '../../common/dto/pagination.dto';
import type { AuthContext } from '../../common/auth/auth.types';

class AuditQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  entityType?: string;

  @IsOptional()
  @IsString()
  entityId?: string;

  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsString()
  action?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  allStores?: string;
}

@ApiTags('audit')
@Controller('audit-logs')
export class AuditController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeContext: StoreContextService,
  ) {}

  @Get()
  @RequirePermissions('audit.view')
  @ApiOperation({ summary: 'Immutable audit trail, newest first' })
  async list(@Query() query: AuditQueryDto, @CurrentAuth() auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const allStores = query.allStores === 'true' && auth.businessWide;
    const where: Prisma.AuditLogWhereInput = {
      ...(allStores ? {} : { OR: [{ storeId }, { storeId: null }] }),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(`${query.from}T00:00:00.000Z`) } : {}),
              ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
    };
    if (query.search) {
      where.AND = [
        {
          OR: [
            { entityType: { contains: query.search } },
            { entityId: { contains: query.search } },
            { userName: { contains: query.search } },
            { reason: { contains: query.search } },
            { requestId: { contains: query.search } },
          ],
        },
      ];
    }
    const { skip, take } = pageArgs(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: orderBy(query.sortBy, query.sortDir, ['createdAt', 'action', 'entityType'] as const, 'createdAt'),
        skip,
        take,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  }
}
