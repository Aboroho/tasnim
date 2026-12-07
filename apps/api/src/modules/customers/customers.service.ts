import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import { StoreContextService } from '../../common/services/store-context.service';
import { orderBy, pageArgs, paginate } from '../../common/dto/pagination.dto';
import { normalizePhone } from '@tasnim/shared';
import type { AuthContext } from '../../common/auth/auth.types';
import type { CreateCustomerDto, CustomerQueryDto, UpdateCustomerDto } from './dto/customer.dto';

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storeContext: StoreContextService,
  ) {}

  async list(query: CustomerQueryDto) {
    const where: Prisma.CustomerWhereInput = {
      ...(query.activeOnly === 'true' ? { isActive: true } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search } },
              { phone: { contains: query.search } },
              { altPhone: { contains: query.search } },
            ],
          }
        : {}),
    };
    const { skip, take } = pageArgs(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        include: { _count: { select: { orders: true, returns: true } } },
        orderBy: orderBy(query.sortBy, query.sortDir, ['name', 'createdAt', 'phone'] as const, 'createdAt'),
        skip,
        take,
      }),
      this.prisma.customer.count({ where }),
    ]);
    return paginate(
      items.map((customer) => ({
        ...customer,
        orderCount: customer._count.orders,
        returnCount: customer._count.returns,
      })),
      total,
      query.page,
      query.pageSize,
    );
  }

  async detail(id: string, auth: AuthContext) {
    const activeStoreId = this.storeContext.requireActiveStore(auth);
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        orders: {
          where: auth.businessWide ? {} : { storeId: activeStoreId },
          orderBy: { orderDate: 'desc' },
          take: 20,
          select: {
            id: true,
            orderNumber: true,
            orderDate: true,
            status: true,
            totalAmount: true,
            store: { select: { id: true, name: true } },
            _count: { select: { items: true } },
          },
        },
        returns: {
          where: auth.businessWide ? {} : { storeId: activeStoreId },
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: { id: true, reference: true, status: true, createdAt: true },
        },
        _count: { select: { orders: true, returns: true } },
      },
    });
    if (!customer) throw Errors.notFound('Customer');
    return {
      ...customer,
      orderCount: customer._count.orders,
      returnCount: customer._count.returns,
    };
  }

  async findByPhone(phone: string) {
    return this.prisma.customer.findFirst({
      where: { phone: normalizePhone(phone) },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(dto: CreateCustomerDto, auth: AuthContext) {
    const customer = await this.prisma.customer.create({
      data: {
        name: dto.name.trim(),
        phone: normalizePhone(dto.phone),
        altPhone: dto.altPhone ? normalizePhone(dto.altPhone) : null,
        address: dto.address ?? null,
        notes: dto.notes ?? null,
      },
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'Customer',
      entityId: customer.id,
      after: { name: customer.name, phone: customer.phone },
    });
    return customer;
  }

  async update(id: string, dto: UpdateCustomerDto, auth: AuthContext) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw Errors.notFound('Customer');
    const updated = await this.prisma.customer.update({
      where: { id },
      data: {
        ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
        ...(dto.phone === undefined ? {} : { phone: normalizePhone(dto.phone) }),
        ...(dto.altPhone === undefined
          ? {}
          : { altPhone: dto.altPhone ? normalizePhone(dto.altPhone) : null }),
        ...(dto.address === undefined ? {} : { address: dto.address }),
        ...(dto.notes === undefined ? {} : { notes: dto.notes }),
        ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
      },
    });
    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'Customer',
      entityId: id,
      before: { name: customer.name, phone: customer.phone, address: customer.address },
      after: { name: updated.name, phone: updated.phone, address: updated.address },
    });
    return updated;
  }
}
