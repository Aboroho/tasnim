import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import type { AuthContext } from '../../common/auth/auth.types';
import type { CreateStoreDto, UpdateStoreDto } from './dto/store.dto';

@Injectable()
export class StoresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Stores the current user may operate in. */
  myStores(auth: AuthContext) {
    return auth.stores;
  }

  async list(auth: AuthContext) {
    const canSeeAll = auth.permissions.includes('*') || auth.permissions.includes('settings.view');
    const stores = await this.prisma.store.findMany({
      where: canSeeAll ? {} : { id: { in: auth.stores.map((s) => s.id) } },
      orderBy: { code: 'asc' },
    });
    return stores;
  }

  async get(id: string, auth: AuthContext) {
    if (!auth.stores.some((store) => store.id === id) && !auth.permissions.includes('*')) {
      throw Errors.storeForbidden();
    }
    const store = await this.prisma.store.findUnique({ where: { id } });
    if (!store) throw Errors.notFound('Store');
    return store;
  }

  async create(dto: CreateStoreDto, auth: AuthContext) {
    const existing = await this.prisma.store.findUnique({ where: { code: dto.code } });
    if (existing) throw Errors.conflict('A store with this code already exists', 'DUPLICATE_STORE_CODE');
    const store = await this.prisma.store.create({
      data: {
        code: dto.code,
        name: dto.name.trim(),
        address: dto.address ?? null,
        phone: dto.phone ?? null,
      },
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'Store',
      entityId: store.id,
      after: { code: store.code, name: store.name },
    });
    return store;
  }

  async update(id: string, dto: UpdateStoreDto, auth: AuthContext) {
    const store = await this.prisma.store.findUnique({ where: { id } });
    if (!store) throw Errors.notFound('Store');
    if (dto.status === 'INACTIVE') {
      const activeOrders = await this.prisma.order.count({
        where: { storeId: id, status: { in: ['PENDING', 'CONFIRMED', 'ON_HOLD', 'DISPATCHED', 'PARTIALLY_DELIVERED'] } },
      });
      if (activeOrders > 0) {
        throw Errors.validation('Store cannot be deactivated while it has open orders');
      }
    }
    const updated = await this.prisma.store.update({
      where: { id },
      data: {
        ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
        ...(dto.address === undefined ? {} : { address: dto.address }),
        ...(dto.phone === undefined ? {} : { phone: dto.phone }),
        ...(dto.status === undefined ? {} : { status: dto.status }),
      },
    });
    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'Store',
      entityId: id,
      before: { name: store.name, status: store.status },
      after: { name: updated.name, status: updated.status, address: updated.address, phone: updated.phone },
    });
    return updated;
  }
}
