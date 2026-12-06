import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';
import { StoreContextService } from '../../common/services/store-context.service';
import { AuditService } from '../../common/services/audit.service';
import type { AuthContext } from '../../common/auth/auth.types';
import type { CreateEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';

/**
 * Employees are store-specific records. A user account may be linked to one
 * employee record; payroll is intentionally out of scope.
 */
@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeContext: StoreContextService,
    private readonly audit: AuditService,
  ) {}

  async list(auth: AuthContext, requestedStoreId?: string, search?: string, includeInactive = false) {
    const storeId = this.storeContext.requireActiveStore(auth, requestedStoreId);
    const employees = await this.prisma.employee.findMany({
      where: {
        storeId,
        ...(includeInactive ? {} : { isActive: true }),
        ...(search
          ? { OR: [{ name: { contains: search } }, { phone: { contains: search } }] }
          : {}),
      },
      orderBy: { name: 'asc' },
      include: {
        store: { select: { id: true, name: true, code: true } },
        user: { select: { id: true, email: true, name: true, status: true } },
      },
    });
    return employees;
  }

  async create(dto: CreateEmployeeDto, auth: AuthContext, requestedStoreId?: string) {
    const storeId = this.storeContext.requireActiveStore(auth, requestedStoreId);
    if (dto.userId) {
      const user = await this.prisma.user.findUnique({
        where: { id: dto.userId },
        include: { employee: true, stores: true },
      });
      if (!user) throw Errors.validation('The selected user does not exist');
      if (user.employee) throw Errors.conflict('This user is already linked to an employee record');
      if (!user.stores.some((entry) => entry.storeId === storeId)) {
        throw Errors.validation('The user is not assigned to the active store');
      }
    }
    const employee = await this.prisma.employee.create({
      data: {
        storeId,
        name: dto.name.trim(),
        phone: dto.phone ?? null,
        designation: dto.designation ?? null,
        joinedAt: dto.joinedAt ? new Date(dto.joinedAt) : null,
        userId: dto.userId ?? null,
        notes: dto.notes ?? null,
      },
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'Employee',
      entityId: employee.id,
      storeId,
      after: { name: employee.name, designation: employee.designation },
    });
    return employee;
  }

  private async loadScoped(id: string, auth: AuthContext, requestedStoreId?: string) {
    const storeId = this.storeContext.requireActiveStore(auth, requestedStoreId);
    const employee = await this.prisma.employee.findFirst({ where: { id, storeId } });
    if (!employee) throw Errors.notFound('Employee');
    return employee;
  }

  async update(id: string, dto: UpdateEmployeeDto, auth: AuthContext, requestedStoreId?: string) {
    const employee = await this.loadScoped(id, auth, requestedStoreId);
    const updated = await this.prisma.employee.update({
      where: { id },
      data: {
        ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
        ...(dto.phone === undefined ? {} : { phone: dto.phone }),
        ...(dto.designation === undefined ? {} : { designation: dto.designation }),
        ...(dto.notes === undefined ? {} : { notes: dto.notes }),
        ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
        ...(dto.isActive === false ? { userId: null } : {}),
      },
    });
    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'Employee',
      entityId: id,
      storeId: employee.storeId,
      before: { name: employee.name, designation: employee.designation, isActive: employee.isActive },
      after: { name: updated.name, designation: updated.designation, isActive: updated.isActive },
    });
    return updated;
  }
}
