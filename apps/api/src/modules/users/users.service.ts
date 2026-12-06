import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BusinessException, Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import { orderBy, pageArgs, paginate } from '../../common/dto/pagination.dto';
import type { AuthContext } from '../../common/auth/auth.types';
import type {
  AdminResetPasswordDto,
  CreateUserDto,
  SetUserStatusDto,
  UpdateUserDto,
  UserListQueryDto,
} from './dto/user.dto';
import { userWithAccessInclude } from '../auth/auth.util';

const SAFE_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  phone: true,
  status: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  roles: { select: { role: { select: { id: true, key: true, name: true } } } },
  stores: {
    select: {
      isDefault: true,
      store: { select: { id: true, code: true, name: true, status: true } },
    },
  },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: UserListQueryDto) {
    const where: Prisma.UserWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.storeId) where.stores = { some: { storeId: query.storeId } };
    if (query.search) {
      where.OR = [
        { name: { contains: query.search } },
        { email: { contains: query.search } },
        { phone: { contains: query.search } },
      ];
    }
    const { skip, take } = pageArgs(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: SAFE_USER_SELECT,
        orderBy: orderBy(query.sortBy, query.sortDir, ['name', 'email', 'createdAt', 'lastLoginAt'] as const, 'createdAt'),
        skip,
        take,
      }),
      this.prisma.user.count({ where }),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  }

  async get(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        ...SAFE_USER_SELECT,
        employee: {
          select: { id: true, designation: true, storeId: true, store: { select: { name: true } } },
        },
      },
    });
    if (!user) throw Errors.notFound('User');
    return user;
  }

  async create(dto: CreateUserDto, auth: AuthContext) {
    const email = dto.email.trim().toLowerCase();
    const roleIds = Array.from(new Set(dto.roleIds));
    const storeIds = Array.from(new Set(dto.storeIds));

    const [roles, stores, existing] = await this.prisma.$transaction([
      this.prisma.role.findMany({ where: { id: { in: roleIds } }, select: { id: true, key: true } }),
      this.prisma.store.findMany({ where: { id: { in: storeIds } }, select: { id: true, status: true } }),
      this.prisma.user.findUnique({ where: { email }, select: { id: true } }),
    ]);
    if (roles.length !== roleIds.length) throw Errors.validation('One or more roles do not exist');
    if (stores.length !== storeIds.length) throw Errors.validation('One or more stores do not exist');
    if (stores.some((store) => store.status !== 'ACTIVE')) {
      throw Errors.validation('Users can only be assigned to active stores');
    }
    if (existing) throw Errors.conflict('A user with this email already exists', 'DUPLICATE_EMAIL');

    const defaultStoreId = dto.defaultStoreId ?? storeIds[0];
    if (!storeIds.includes(defaultStoreId)) {
      throw Errors.validation('Default store must be one of the assigned stores');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await this.prisma.user.create({
      data: {
        email,
        name: dto.name.trim(),
        phone: dto.phone ?? null,
        passwordHash,
        status: 'ACTIVE',
        mustChangePassword: true,
        roles: { create: roleIds.map((roleId) => ({ roleId })) },
        stores: {
          create: storeIds.map((storeId) => ({ storeId, isDefault: storeId === defaultStoreId })),
        },
        ...(dto.employee
          ? {
              employee: {
                create: {
                  storeId: dto.employee.storeId,
                  name: dto.name.trim(),
                  phone: dto.employee.phone ?? dto.phone ?? null,
                  designation: dto.employee.designation ?? null,
                  joinedAt: dto.employee.joinedAt ? new Date(dto.employee.joinedAt) : null,
                },
              },
            }
          : {}),
      },
      select: SAFE_USER_SELECT,
    });

    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'User',
      entityId: user.id,
      after: { email: user.email, name: user.name, roles: roles.map((r) => r.key), storeIds },
    });
    return user;
  }

  async update(id: string, dto: UpdateUserDto, auth: AuthContext) {
    const existing = await this.prisma.user.findUnique({
      where: { id },
      include: { roles: true, stores: true },
    });
    if (!existing) throw Errors.notFound('User');

    if (dto.roleIds) {
      const roles = await this.prisma.role.findMany({ where: { id: { in: dto.roleIds } } });
      if (roles.length !== new Set(dto.roleIds).size) throw Errors.validation('One or more roles do not exist');
      // Prevent removing the last admin.
      if (existing.roles.some((r) => r.roleId) && !dto.roleIds.length) {
        throw Errors.validation('A user must have at least one role');
      }
    }
    if (dto.storeIds) {
      const stores = await this.prisma.store.findMany({ where: { id: { in: dto.storeIds } } });
      if (stores.length !== new Set(dto.storeIds).size) throw Errors.validation('One or more stores do not exist');
      if (stores.some((s) => s.status !== 'ACTIVE')) {
        throw Errors.validation('Users can only be assigned to active stores');
      }
    }
    if (dto.email) {
      const email = dto.email.trim().toLowerCase();
      const duplicate = await this.prisma.user.findFirst({ where: { email, id: { not: id } } });
      if (duplicate) throw Errors.conflict('A user with this email already exists', 'DUPLICATE_EMAIL');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.roleIds) {
        await tx.userRole.deleteMany({ where: { userId: id } });
        await tx.userRole.createMany({ data: dto.roleIds.map((roleId) => ({ userId: id, roleId })) });
      }
      if (dto.storeIds) {
        await tx.userStore.deleteMany({ where: { userId: id } });
        const defaultStoreId = dto.defaultStoreId ?? dto.storeIds[0];
        await tx.userStore.createMany({
          data: dto.storeIds.map((storeId) => ({
            userId: id,
            storeId,
            isDefault: storeId === defaultStoreId,
          })),
        });
        // Clear active store when it is no longer assigned.
        await tx.session.updateMany({
          where: { userId: id, activeStoreId: { notIn: dto.storeIds } },
          data: { activeStoreId: null },
        });
      } else if (dto.defaultStoreId !== undefined) {
        await tx.userStore.updateMany({ where: { userId: id }, data: { isDefault: false } });
        if (dto.defaultStoreId) {
          await tx.userStore.updateMany({
            where: { userId: id, storeId: dto.defaultStoreId },
            data: { isDefault: true },
          });
        }
      }
      return tx.user.update({
        where: { id },
        data: {
          ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
          ...(dto.phone === undefined ? {} : { phone: dto.phone }),
          ...(dto.email === undefined ? {} : { email: dto.email.trim().toLowerCase() }),
        },
        select: SAFE_USER_SELECT,
      });
    });

    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'User',
      entityId: id,
      before: { name: existing.name, email: existing.email },
      after: { name: updated.name, email: updated.email, roleIds: dto.roleIds, storeIds: dto.storeIds },
    });
    return updated;
  }

  async setStatus(id: string, dto: SetUserStatusDto, auth: AuthContext) {
    const user = await this.prisma.user.findUnique({ where: { id }, include: { roles: { include: { role: true } } } });
    if (!user) throw Errors.notFound('User');
    if (user.id === auth.userId && dto.status !== 'ACTIVE') {
      throw Errors.validation('You cannot deactivate your own account');
    }
    if (dto.status !== 'ACTIVE' && user.roles.some((r) => r.role.key === 'ADMIN')) {
      const activeAdmins = await this.prisma.user.count({
        where: { status: 'ACTIVE', roles: { some: { role: { key: 'ADMIN' } } } },
      });
      if (activeAdmins <= 1) throw Errors.validation('At least one active administrator is required');
    }
    const updated = await this.prisma.user.update({
      where: { id },
      data: { status: dto.status },
      select: SAFE_USER_SELECT,
    });
    if (dto.status !== 'ACTIVE') {
      await this.prisma.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await this.audit.recordAuth(auth, {
      action: 'STATUS_CHANGE',
      entityType: 'User',
      entityId: id,
      before: { status: user.status },
      after: { status: dto.status },
    });
    return updated;
  }

  async resetPassword(id: string, dto: AdminResetPasswordDto, auth: AuthContext) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw Errors.notFound('User');
    const temporaryPassword =
      dto.password ?? `Tsn${randomBytes(5).toString('hex')}${randomBytes(2).toString('hex')}`;
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: {
          passwordHash,
          mustChangePassword: dto.requireChange ?? true,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      }),
      this.prisma.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'User',
      entityId: id,
      reason: 'Administrator reset password',
    });
    return { temporaryPassword, mustChangePassword: dto.requireChange ?? true };
  }

  async revokeSessions(id: string, auth: AuthContext) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw Errors.notFound('User');
    const result = await this.prisma.session.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.recordAuth(auth, {
      action: 'DELETE',
      entityType: 'Session',
      entityId: id,
      reason: 'All sessions revoked by administrator',
    });
    return { revoked: result.count };
  }

  async access(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: userWithAccessInclude,
    });
    if (!user) throw Errors.notFound('User');
    return user;
  }

  assertNotSelf(id: string, auth: AuthContext, action: string): void {
    if (id === auth.userId) throw new BusinessException('SELF_ACTION_FORBIDDEN', `You cannot ${action} your own account`);
  }
}
