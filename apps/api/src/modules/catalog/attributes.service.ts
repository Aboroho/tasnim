import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import type { AuthContext } from '../../common/auth/auth.types';
import type { CreateAttributeDto, UpdateAttributeDto } from './dto/catalog.dto';
import { attributeValueCode, slugify } from './catalog.utils';

@Injectable()
export class AttributesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(includeInactive = false) {
    const attributes = await this.prisma.attribute.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        values: {
          orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }],
          include: { _count: { select: { variantLinks: true } } },
        },
        _count: { select: { products: true } },
      },
    });
    return attributes.map((attribute) => ({
      id: attribute.id,
      name: attribute.name,
      code: attribute.code,
      type: attribute.type,
      sortOrder: attribute.sortOrder,
      isActive: attribute.isActive,
      productCount: attribute._count.products,
      values: attribute.values.map((value) => ({
        id: value.id,
        attributeId: value.attributeId,
        value: value.value,
        code: value.code,
        sortOrder: value.sortOrder,
        isActive: value.isActive,
        variantCount: value._count.variantLinks,
      })),
    }));
  }

  async create(dto: CreateAttributeDto, auth: AuthContext) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.attribute.findUnique({ where: { code } });
    if (existing) throw Errors.conflict('An attribute with this code already exists', 'DUPLICATE_ATTRIBUTE_CODE');

    const seenCodes = new Set<string>();
    const seenValues = new Set<string>();
    for (const value of dto.values) {
      const normalizedValue = value.value.trim().toLowerCase();
      const valueCode = (value.code ?? attributeValueCode(value.value)).toLowerCase();
      if (seenCodes.has(valueCode)) throw Errors.validation(`Duplicate attribute value code: ${valueCode}`);
      if (seenValues.has(normalizedValue)) throw Errors.validation(`Duplicate attribute value: ${value.value}`);
      seenCodes.add(valueCode);
      seenValues.add(normalizedValue);
    }

    const attribute = await this.prisma.attribute.create({
      data: {
        name: dto.name.trim(),
        code,
        type: dto.type ?? 'SELECT',
        sortOrder: dto.sortOrder ?? 0,
        values: {
          create: dto.values.map((value, index) => ({
            value: value.value.trim(),
            code: (value.code ?? attributeValueCode(value.value)).toLowerCase(),
            sortOrder: value.sortOrder ?? index,
            isActive: value.isActive ?? true,
          })),
        },
      },
      include: { values: true },
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'Attribute',
      entityId: attribute.id,
      after: { name: attribute.name, code: attribute.code },
    });
    return attribute;
  }

  async update(id: string, dto: UpdateAttributeDto, auth: AuthContext) {
    const attribute = await this.prisma.attribute.findUnique({
      where: { id },
      include: { values: { include: { _count: { select: { variantLinks: true } } } } },
    });
    if (!attribute) throw Errors.notFound('Attribute');

    await this.prisma.$transaction(async (tx) => {
      await tx.attribute.update({
        where: { id },
        data: {
          ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
          ...(dto.sortOrder === undefined ? {} : { sortOrder: dto.sortOrder }),
          ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
        },
      });
      if (!dto.values) return;

      const payloadIds = new Set(dto.values.filter((v) => v.id).map((v) => v.id as string));
      for (const existingValue of attribute.values) {
        if (payloadIds.has(existingValue.id)) continue;
        if (existingValue._count.variantLinks > 0) {
          throw Errors.conflict(
            `Attribute value "${existingValue.value}" is used by variants and cannot be removed`,
            'ATTRIBUTE_VALUE_IN_USE',
            { valueId: existingValue.id },
          );
        }
        await tx.attributeValue.delete({ where: { id: existingValue.id } });
      }

      for (const [index, input] of dto.values.entries()) {
        if (input.id) {
          const current = attribute.values.find((value) => value.id === input.id);
          if (!current) throw Errors.validation('Attribute value does not belong to this attribute');
          if (input.isActive === false && current._count.variantLinks > 0) {
            throw Errors.conflict(
              `Attribute value "${current.value}" is used by variants and cannot be deactivated`,
              'ATTRIBUTE_VALUE_IN_USE',
            );
          }
          await tx.attributeValue.update({
            where: { id: input.id },
            data: {
              value: input.value.trim(),
              code: (input.code ?? attributeValueCode(input.value)).toLowerCase(),
              sortOrder: input.sortOrder ?? index,
              ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
            },
          });
        } else {
          await tx.attributeValue.create({
            data: {
              attributeId: id,
              value: input.value.trim(),
              code: (input.code ?? attributeValueCode(input.value)).toLowerCase(),
              sortOrder: input.sortOrder ?? index,
              isActive: input.isActive ?? true,
            },
          });
        }
      }
    });

    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'Attribute',
      entityId: id,
      before: { name: attribute.name, values: attribute.values.map((v) => v.value) },
      after: { name: dto.name ?? attribute.name, values: dto.values?.map((v) => v.value) },
    });
    return this.prisma.attribute.findUnique({
      where: { id },
      include: { values: { orderBy: { sortOrder: 'asc' } } },
    });
  }

  async remove(id: string, auth: AuthContext) {
    const attribute = await this.prisma.attribute.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    });
    if (!attribute) throw Errors.notFound('Attribute');
    if (attribute._count.products > 0) {
      throw Errors.conflict(
        'Attribute is used by products. Deactivate it instead.',
        'ATTRIBUTE_IN_USE',
      );
    }
    await this.prisma.attribute.delete({ where: { id } });
    await this.audit.recordAuth(auth, {
      action: 'DELETE',
      entityType: 'Attribute',
      entityId: id,
      before: { name: attribute.name, code: attribute.code },
    });
    return { deleted: true };
  }

  /** Suggestion helper for the UI; codes are normalized slugs. */
  suggestCode(value: string): { code: string; slug: string } {
    return { code: attributeValueCode(value), slug: slugify(value) };
  }
}
