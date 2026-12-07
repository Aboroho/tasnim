import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import type { AuthContext } from '../../common/auth/auth.types';
import type { CreateRoleDto, UpdateRoleDto } from './dto/role.dto';

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listRoles() {
    const roles = await this.prisma.role.findMany({
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      include: {
        permissions: { include: { permission: true } },
        _count: { select: { users: true } },
      },
    });
    return roles.map((role) => ({
      id: role.id,
      key: role.key,
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      userCount: role._count.users,
      permissions: role.permissions
        .map((entry) => entry.permission.key)
        .sort((a, b) => a.localeCompare(b)),
    }));
  }

  async listPermissions() {
    const permissions = await this.prisma.permission.findMany({ orderBy: [{ group: 'asc' }, { key: 'asc' }] });
    return permissions.map((permission) => ({
      id: permission.id,
      key: permission.key,
      group: permission.group,
      label: permission.label,
      description: permission.description,
    }));
  }

  async getRole(id: string) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: { permissions: { include: { permission: true } } },
    });
    if (!role) throw Errors.notFound('Role');
    return {
      id: role.id,
      key: role.key,
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      permissions: role.permissions.map((entry) => entry.permission.key),
    };
  }

  async create(dto: CreateRoleDto, auth: AuthContext) {
    const existing = await this.prisma.role.findUnique({ where: { key: dto.key } });
    if (existing) throw Errors.conflict('A role with this key already exists', 'DUPLICATE_ROLE_KEY');
    await this.assertPermissionKeys(dto.permissionKeys);

    const role = await this.prisma.role.create({
      data: {
        key: dto.key.trim(),
        name: dto.name.trim(),
        description: dto.description ?? null,
        permissions: {
          create: dto.permissionKeys.map((key) => ({ permission: { connect: { key } } })),
        },
      },
      include: { permissions: { include: { permission: true } } },
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'Role',
      entityId: role.id,
      after: { key: role.key, permissions: dto.permissionKeys },
    });
    return this.getRole(role.id);
  }

  async update(id: string, dto: UpdateRoleDto, auth: AuthContext) {
    const role = await this.prisma.role.findUnique({ where: { id } });
    if (!role) throw Errors.notFound('Role');
    if (role.key === 'ADMIN' && dto.permissionKeys) {
      throw Errors.validation('Admin permissions are managed by the system and cannot be restricted');
    }
    if (dto.permissionKeys) await this.assertPermissionKeys(dto.permissionKeys);

    await this.prisma.$transaction(async (tx) => {
      await tx.role.update({
        where: { id },
        data: {
          ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
          ...(dto.description === undefined ? {} : { description: dto.description }),
        },
      });
      if (dto.permissionKeys) {
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        const permissions = await tx.permission.findMany({
          where: { key: { in: Array.from(new Set(dto.permissionKeys)) } },
          select: { id: true },
        });
        if (permissions.length !== new Set(dto.permissionKeys).size) {
          throw Errors.validation('One or more permission keys are invalid');
        }
        await tx.rolePermission.createMany({
          data: permissions.map((permission) => ({ roleId: id, permissionId: permission.id })),
        });
      }
    });
    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'Role',
      entityId: id,
      before: { name: role.name },
      after: { name: dto.name, permissions: dto.permissionKeys },
    });
    return this.getRole(id);
  }

  async remove(id: string, auth: AuthContext) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });
    if (!role) throw Errors.notFound('Role');
    if (role.isSystem) throw Errors.validation('System roles cannot be deleted');
    if (role._count.users > 0) {
      throw Errors.conflict('This role is assigned to users and cannot be deleted', 'ROLE_IN_USE');
    }
    await this.prisma.role.delete({ where: { id } });
    await this.audit.recordAuth(auth, {
      action: 'DELETE',
      entityType: 'Role',
      entityId: id,
      before: { key: role.key, name: role.name },
    });
    return { deleted: true };
  }

  private async assertPermissionKeys(keys: string[]): Promise<void> {
    const unique = Array.from(new Set(keys));
    const found = await this.prisma.permission.count({ where: { key: { in: unique } } });
    if (found !== unique.length) {
      throw Errors.validation('One or more permission keys are invalid');
    }
  }
}
