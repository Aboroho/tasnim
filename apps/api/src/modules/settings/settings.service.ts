import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/services/audit.service';
import { Errors } from '../../common/errors/business.exception';
import type { AuthContext } from '../../common/auth/auth.types';
import type { BulkUpdateSettingsDto, UpdateSettingDto } from './dto/settings.dto';

/** Keys safe to expose to any authenticated user (business identity + UI defaults). */
const PUBLIC_KEYS = new Set([
  'business.name',
  'business.legal_name',
  'business.phone',
  'business.email',
  'business.address',
  'business.logo_url',
  'business.currency',
  'business.timezone',
  'business.invoice_prefix',
  'ui.low_stock_threshold',
  'ui.products_page_size',
  'orders.default_shipping_charge',
  'orders.default_packaging_charge',
  'orders.cod_enabled',
  'courier.default_code',
  'courier.delivery_charge_dhaka',
  'courier.delivery_charge_outside',
  'courier.return_charge',
]);

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async all(auth: AuthContext) {
    const rows = await this.prisma.systemSetting.findMany({ orderBy: { key: 'asc' } });
    const canManage = auth.businessWide && (auth.permissions.includes('settings.manage') || auth.permissions.includes('*'));
    return rows
      .filter((row) => canManage || PUBLIC_KEYS.has(row.key))
      .map((row) => ({
        key: row.key,
        value: row.value,
        description: row.description,
        updatedAt: row.updatedAt,
        ...(canManage ? { updatedById: row.updatedById } : {}),
      }));
  }

  async publicSettings() {
    const rows = await this.prisma.systemSetting.findMany({
      where: { key: { in: [...PUBLIC_KEYS] } },
    });
    const map: Record<string, unknown> = {};
    for (const row of rows) map[row.key] = row.value;
    if (map['ui.low_stock_threshold'] === undefined) map['ui.low_stock_threshold'] = 3;
    if (map['business.currency'] === undefined) map['business.currency'] = 'BDT';
    if (map['business.timezone'] === undefined) map['business.timezone'] = 'Asia/Dhaka';
    return map;
  }

  async get(key: string, auth: AuthContext) {
    const row = await this.prisma.systemSetting.findUnique({ where: { key } });
    if (!row) throw Errors.notFound('Setting');
    const canManage = auth.businessWide && (auth.permissions.includes('settings.manage') || auth.permissions.includes('*'));
    if (!canManage && !PUBLIC_KEYS.has(key)) throw Errors.forbidden('This setting is restricted');
    return { key: row.key, value: row.value, description: row.description, updatedAt: row.updatedAt };
  }

  private assertManage(auth: AuthContext) {
    if (!auth.businessWide || (!auth.permissions.includes('settings.manage') && !auth.permissions.includes('*'))) {
      throw Errors.forbidden('Only business administrators can change settings');
    }
  }

  async upsert(key: string, dto: UpdateSettingDto, auth: AuthContext) {
    this.assertManage(auth);
    const before = await this.prisma.systemSetting.findUnique({ where: { key } });
    const row = await this.prisma.systemSetting.upsert({
      where: { key },
      create: {
        key,
        value: dto.value as Prisma.InputJsonValue,
        description: dto.description ?? null,
        updatedById: auth.userId,
      },
      update: {
        value: dto.value as Prisma.InputJsonValue,
        ...(dto.description === undefined ? {} : { description: dto.description }),
        updatedById: auth.userId,
      },
    });
    await this.audit.recordAuth(auth, {
      action: before ? 'UPDATE' : 'CREATE',
      entityType: 'SystemSetting',
      entityId: row.id,
      before: before ? { value: before.value } : undefined,
      after: { key, value: row.value },
    });
    return { key: row.key, value: row.value, description: row.description, updatedAt: row.updatedAt };
  }

  async bulkUpdate(dto: BulkUpdateSettingsDto, auth: AuthContext) {
    this.assertManage(auth);
    const results = [];
    for (const item of dto.items) {
      results.push(await this.upsert(item.key, { value: item.value, description: item.description }, auth));
    }
    return { updated: results.length, settings: results };
  }

  async reset(key: string, auth: AuthContext) {
    this.assertManage(auth);
    const existing = await this.prisma.systemSetting.findUnique({ where: { key } });
    if (!existing) throw Errors.notFound('Setting');
    await this.prisma.systemSetting.delete({ where: { key } });
    await this.audit.recordAuth(auth, {
      action: 'DELETE',
      entityType: 'SystemSetting',
      entityId: existing.id,
      before: { key, value: existing.value },
      reason: 'Setting reset to default',
    });
    return { key, deleted: true };
  }

  async salesChannels() {
    return this.prisma.salesChannel.findMany({ orderBy: { sortOrder: 'asc' } });
  }
}
