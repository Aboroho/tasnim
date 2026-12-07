import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { buildVariantSku } from '@tasnim/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import { StoreContextService } from '../../common/services/store-context.service';
import { cost, money } from '../../common/money/money';
import { orderBy, pageArgs, paginate, type PaginationQueryDto } from '../../common/dto/pagination.dto';
import type { AuthContext } from '../../common/auth/auth.types';
import type { UpdateVariantDto, VariantHistoryQueryDto, VariantInputDto } from './dto/catalog.dto';
import { loadAttributes, validateVariantSelection } from './catalog.utils';

@Injectable()
export class VariantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storeContext: StoreContextService,
  ) {}

  private async loadVariant(id: string) {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id },
      include: {
        product: { select: { id: true, name: true, baseSku: true } },
        attributeValues: { include: { attributeValue: { include: { attribute: true } } } },
      },
    });
    if (!variant) throw Errors.notFound('Variant');
    return variant;
  }

  async update(id: string, dto: UpdateVariantDto, auth: AuthContext) {
    const variant = await this.loadVariant(id);

    if (dto.sku !== undefined) {
      const sku = dto.sku.trim();
      if (!sku) throw Errors.validation('Variant SKU cannot be empty');
      const duplicate = await this.prisma.productVariant.findFirst({
        where: { sku, id: { not: id } },
        select: { id: true },
      });
      if (duplicate) {
        throw Errors.conflict('This variant SKU is already in use', 'DUPLICATE_SKU', { sku });
      }
    }
    if (dto.barcode) {
      const duplicate = await this.prisma.productVariant.findFirst({
        where: { barcode: dto.barcode, id: { not: id } },
        select: { id: true },
      });
      if (duplicate) throw Errors.conflict('This barcode is already in use', 'DUPLICATE_BARCODE');
    }
    if (dto.status && dto.status !== 'ACTIVE') {
      const stock = await this.prisma.inventoryBalance.aggregate({
        where: { variantId: id },
        _sum: {
          onHand: true,
          reserved: true,
          withCourier: true,
          awaitingInspection: true,
          inTransitOut: true,
        },
      });
      const businessStock =
        (stock._sum.onHand ?? 0) +
        (stock._sum.reserved ?? 0) +
        (stock._sum.withCourier ?? 0) +
        (stock._sum.awaitingInspection ?? 0) +
        (stock._sum.inTransitOut ?? 0);
      if (businessStock > 0) {
        throw Errors.conflict(
          'This variant still holds stock. Clear or transfer stock before deactivating it.',
          'VARIANT_HAS_STOCK',
        );
      }
    }

    const updated = await this.prisma.productVariant.update({
      where: { id },
      data: {
        ...(dto.sku === undefined ? {} : { sku: dto.sku.trim() }),
        ...(dto.price === undefined ? {} : { price: dto.price ? money(dto.price) : null }),
        ...(dto.purchaseCost === undefined
          ? {}
          : { purchaseCost: dto.purchaseCost ? cost(dto.purchaseCost) : null }),
        ...(dto.barcode === undefined ? {} : { barcode: dto.barcode || null }),
        ...(dto.status === undefined ? {} : { status: dto.status }),
        ...(dto.imageUrl === undefined ? {} : { imageUrl: dto.imageUrl }),
        ...(dto.metadata === undefined ? {} : { metadata: dto.metadata as Prisma.InputJsonValue }),
      },
    });

    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'ProductVariant',
      entityId: id,
      before: {
        sku: variant.sku,
        price: variant.price?.toString() ?? null,
        status: variant.status,
        barcode: variant.barcode,
      },
      after: {
        sku: dto.sku,
        price: dto.price,
        status: dto.status,
        barcode: dto.barcode,
        note: dto.sku !== undefined && dto.sku.trim() !== variant.sku ? 'Manual SKU edit' : undefined,
      },
    });
    return this.loadVariant(id);
  }

  async addToProduct(productId: string, dto: VariantInputDto, auth: AuthContext) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: {
        attributes: { include: { attribute: { include: { values: true } } }, orderBy: { sortOrder: 'asc' } },
        variants: {
          select: { id: true, sku: true, attributeValues: { select: { attributeValueId: true } } },
        },
      },
    });
    if (!product) throw Errors.notFound('Product');
    if (product.status === 'ARCHIVED') {
      throw Errors.conflict('Cannot add variants to an archived product', 'PRODUCT_ARCHIVED');
    }
    if (product.attributes.length === 0) {
      throw Errors.validation('Product has no attributes configured');
    }
    const attributes = await loadAttributes(
      this.prisma,
      product.attributes.map((link) => link.attributeId),
    );
    const selection = validateVariantSelection(dto.attributeValueIds, attributes);
    const sku = (dto.sku?.trim() || buildVariantSku(product.baseSku, selection.values)).trim();

    const duplicateSku = await this.prisma.productVariant.findUnique({ where: { sku }, select: { id: true } });
    if (duplicateSku) {
      throw Errors.conflict('This variant SKU is already in use', 'DUPLICATE_SKU', { sku });
    }
    const key = [...selection.attributeValueIds].sort().join('|');
    const duplicateCombination = product.variants.some(
      (existing) => [...existing.attributeValues.map((link) => link.attributeValueId)].sort().join('|') === key,
    );
    if (duplicateCombination) {
      throw Errors.conflict('This attribute combination already exists', 'DUPLICATE_VARIANT');
    }
    if (dto.barcode) {
      const duplicateBarcode = await this.prisma.productVariant.findFirst({
        where: { barcode: dto.barcode },
        select: { id: true },
      });
      if (duplicateBarcode) throw Errors.conflict('This barcode is already in use', 'DUPLICATE_BARCODE');
    }

    const valueToAttribute = new Map<string, string>();
    for (const attribute of attributes) {
      for (const value of attribute.values) valueToAttribute.set(value.id, attribute.id);
    }

    const variant = await this.prisma.productVariant.create({
      data: {
        productId,
        sku,
        price: dto.price ? money(dto.price) : null,
        purchaseCost: dto.purchaseCost ? cost(dto.purchaseCost) : null,
        barcode: dto.barcode ?? null,
        status: dto.status ?? 'ACTIVE',
        imageUrl: dto.imageUrl ?? null,
        attributeValues: {
          create: selection.attributeValueIds.map((attributeValueId) => ({
            attributeId: valueToAttribute.get(attributeValueId)!,
            attributeValueId,
          })),
        },
      },
      include: { attributeValues: { include: { attributeValue: { include: { attribute: true } } } } },
    });

    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'ProductVariant',
      entityId: variant.id,
      after: { sku: variant.sku, values: selection.values, productId },
    });
    return variant;
  }

  async archive(id: string, auth: AuthContext) {
    const variant = await this.loadVariant(id);
    const stock = await this.prisma.inventoryBalance.aggregate({
      where: { variantId: id },
      _sum: { onHand: true, reserved: true, withCourier: true, awaitingInspection: true, inTransitOut: true },
    });
    const total =
      (stock._sum.onHand ?? 0) +
      (stock._sum.reserved ?? 0) +
      (stock._sum.withCourier ?? 0) +
      (stock._sum.awaitingInspection ?? 0) +
      (stock._sum.inTransitOut ?? 0);
    if (total > 0) {
      throw Errors.conflict('This variant still holds stock and cannot be archived', 'VARIANT_HAS_STOCK');
    }
    await this.prisma.productVariant.update({ where: { id }, data: { status: 'ARCHIVED' } });
    await this.audit.recordAuth(auth, {
      action: 'ARCHIVE',
      entityType: 'ProductVariant',
      entityId: id,
      before: { sku: variant.sku, status: variant.status },
      after: { status: 'ARCHIVED' },
    });
    return this.loadVariant(id);
  }

  /** Catalog-wide variant search for purchasing, including variants with no stock in the active store. */
  async search(query: PaginationQueryDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const where: Prisma.ProductVariantWhereInput = {
      status: 'ACTIVE',
      product: { status: 'ACTIVE' },
    };
    if (query.search) {
      where.OR = [
        { sku: { contains: query.search } },
        { product: { name: { contains: query.search } } },
        { product: { baseSku: { contains: query.search } } },
      ];
    }
    const { skip, take } = pageArgs(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.productVariant.findMany({
        where,
        include: {
          product: { select: { id: true, name: true, baseSku: true, sellingPrice: true, discountPrice: true } },
          attributeValues: { include: { attributeValue: { include: { attribute: true } } } },
          balances: { where: { storeId }, select: { onHand: true, reserved: true } },
        },
        orderBy: { sku: 'asc' },
        skip,
        take,
      }),
      this.prisma.productVariant.count({ where }),
    ]);
    return paginate(
      items.map((variant) => {
        const balance = variant.balances[0];
        const available = balance ? Math.max(0, balance.onHand - balance.reserved) : 0;
        return {
          variantId: variant.id,
          sku: variant.sku,
          productName: variant.product.name,
          baseSku: variant.product.baseSku,
          image: variant.imageUrl,
          attributes: variant.attributeValues
            .map((link) => ({ name: link.attributeValue.attribute.name, value: link.attributeValue.value }))
            .sort((a, b) => a.name.localeCompare(b.name)),
          available,
          onHand: balance?.onHand ?? 0,
          price: (variant.price ?? variant.product.discountPrice ?? variant.product.sellingPrice).toString(),
        };
      }),
      total,
      query.page,
      query.pageSize,
    );
  }

  async history(id: string, query: VariantHistoryQueryDto, auth: AuthContext) {
    const variant = await this.loadVariant(id);
    const activeStoreId = this.storeContext.requireActiveStore(auth);
    const storeId = query.storeId ?? activeStoreId;
    this.storeContext.assertStoreAccess(auth, storeId);
    if (!auth.businessWide && storeId !== activeStoreId) {
      throw Errors.storeForbidden();
    }

    const where: Prisma.InventoryMovementWhereInput = { variantId: id, storeId };
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
      };
    }
    const { skip, take } = pageArgs(query);
    const [movements, total, orderItems] = await this.prisma.$transaction([
      this.prisma.inventoryMovement.findMany({
        where,
        orderBy: orderBy(query.sortBy, query.sortDir, ['createdAt'] as const, 'createdAt'),
        skip,
        take,
      }),
      this.prisma.inventoryMovement.count({ where }),
      this.prisma.orderItem.findMany({
        where: { variantId: id, order: { storeId } },
        orderBy: { id: 'desc' },
        take: 10,
        select: {
          id: true,
          order: { select: { id: true, orderNumber: true, orderDate: true, status: true } },
          quantity: true,
          deliveredQty: true,
          returnedQty: true,
          variantSku: true,
          unitPrice: true,
        },
      }),
    ]);

    return {
      variant: { id: variant.id, sku: variant.sku, productId: variant.product.id, productName: variant.product.name },
      movements: paginate(movements, total, query.page, query.pageSize),
      recentOrders: orderItems,
    };
  }
}
