import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import { orderBy, pageArgs, paginate } from '../../common/dto/pagination.dto';
import type { AuthContext } from '../../common/auth/auth.types';
import type { CreateSupplierDto, SupplierQueryDto, UpdateSupplierDto } from './dto/supplier.dto';

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: SupplierQueryDto) {
    const where: Prisma.SupplierWhereInput = {
      ...(query.activeOnly === 'true' ? { isActive: true } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search } },
              { phone: { contains: query.search } },
              { email: { contains: query.search } },
            ],
          }
        : {}),
    };
    const { skip, take } = pageArgs(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.supplier.findMany({
        where,
        include: { _count: { select: { purchases: true } } },
        orderBy: orderBy(query.sortBy, query.sortDir, ['name', 'createdAt'] as const, 'name'),
        skip,
        take,
      }),
      this.prisma.supplier.count({ where }),
    ]);
    return paginate(
      items.map((supplier) => ({ ...supplier, purchaseCount: supplier._count.purchases })),
      total,
      query.page,
      query.pageSize,
    );
  }

  async get(id: string) {
    const supplier = await this.prisma.supplier.findUnique({
      where: { id },
      include: {
        purchases: {
          orderBy: { purchaseDate: 'desc' },
          take: 20,
          select: {
            id: true,
            reference: true,
            purchaseDate: true,
            status: true,
            subtotal: true,
            additionalCostTotal: true,
            store: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!supplier) throw Errors.notFound('Supplier');
    return supplier;
  }

  async create(dto: CreateSupplierDto, auth: AuthContext) {
    const supplier = await this.prisma.supplier.create({
      data: {
        name: dto.name.trim(),
        phone: dto.phone ?? null,
        email: dto.email ?? null,
        address: dto.address ?? null,
        notes: dto.notes ?? null,
      },
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'Supplier',
      entityId: supplier.id,
      after: { name: supplier.name, phone: supplier.phone },
    });
    return supplier;
  }

  async update(id: string, dto: UpdateSupplierDto, auth: AuthContext) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id } });
    if (!supplier) throw Errors.notFound('Supplier');
    const updated = await this.prisma.supplier.update({
      where: { id },
      data: {
        ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
        ...(dto.phone === undefined ? {} : { phone: dto.phone }),
        ...(dto.email === undefined ? {} : { email: dto.email }),
        ...(dto.address === undefined ? {} : { address: dto.address }),
        ...(dto.notes === undefined ? {} : { notes: dto.notes }),
        ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
      },
    });
    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'Supplier',
      entityId: id,
      before: supplier,
      after: updated,
    });
    return updated;
  }
}
