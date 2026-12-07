import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import { SequenceService } from '../../common/services/sequence.service';
import { StoreContextService } from '../../common/services/store-context.service';
import { orderBy, pageArgs, paginate } from '../../common/dto/pagination.dto';
import { InventoryLedgerService } from './inventory-ledger.service';
import type { AuthContext } from '../../common/auth/auth.types';
import type {
  CreateAdjustmentDto,
  InventoryQueryDto,
  MovementQueryDto,
} from './dto/inventory.dto';
import { ymdCompact } from '../../common/utils/date';

const LOW_STOCK_THRESHOLD = 3;

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
    private readonly storeContext: StoreContextService,
    private readonly audit: AuditService,
    private readonly sequence: SequenceService,
  ) {}

  private resolveStore(auth: AuthContext, requested?: string): string {
    const active = this.storeContext.requireActiveStore(auth);
    if (requested && requested !== active) {
      if (!auth.businessWide) throw Errors.storeForbidden();
      this.storeContext.assertStoreAccess(auth, requested);
      return requested;
    }
    return active;
  }

  async overview(query: InventoryQueryDto, auth: AuthContext) {
    const storeId = this.resolveStore(auth, query.storeId);
    const where: Prisma.InventoryBalanceWhereInput = {
      storeId,
      ...(query.inStockOnly === 'true' ? { onHand: { gt: 0 } } : {}),
      variant: {
        ...(query.categoryId ? { product: { categoryId: query.categoryId } } : {}),
        ...(query.search
          ? {
              OR: [
                { sku: { contains: query.search } },
                { product: { name: { contains: query.search } } },
                { product: { baseSku: { contains: query.search } } },
              ],
            }
          : {}),
      },
    };

    const { skip, take } = pageArgs(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.inventoryBalance.findMany({
        where,
        include: {
          variant: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  baseSku: true,
                  status: true,
                  sellingPrice: true,
                  discountPrice: true,
                  images: { where: { isPrimary: true }, take: 1, select: { url: true } },
                },
              },
              attributeValues: {
                include: { attributeValue: { include: { attribute: true } } },
            },
              cost: { select: { averageCost: true } },
            },
          },
        },
        orderBy: orderBy(query.sortBy, query.sortDir, ['updatedAt', 'onHand', 'variantId'] as const, 'updatedAt'),
        skip,
        take,
      }),
      this.prisma.inventoryBalance.count({ where }),
    ]);

    const rows = items
      .filter((balance) => {
        if (query.lowStockOnly !== 'true') return true;
        const available = balance.onHand - balance.reserved;
        return available > 0 && available <= LOW_STOCK_THRESHOLD;
      })
      .map((balance) => ({
        storeId: balance.storeId,
        variantId: balance.variantId,
        sku: balance.variant.sku,
        variantStatus: balance.variant.status,
        productId: balance.variant.product.id,
        productName: balance.variant.product.name,
        baseSku: balance.variant.product.baseSku,
        productStatus: balance.variant.product.status,
        price: (
          balance.variant.price ??
          balance.variant.product.discountPrice ??
          balance.variant.product.sellingPrice
        ).toString(),
        image: balance.variant.product.images[0]?.url ?? null,
        attributes: balance.variant.attributeValues.map((link) => ({
          name: link.attributeValue.attribute.name,
          value: link.attributeValue.value,
        })),
        onHand: balance.onHand,
        reserved: balance.reserved,
        available: Math.max(0, balance.onHand - balance.reserved),
        damaged: balance.damaged,
        awaitingInspection: balance.awaitingInspection,
        withCourier: balance.withCourier,
        inTransitOut: balance.inTransitOut,
        averageCost: balance.variant.cost?.averageCost ?? null,
        updatedAt: balance.updatedAt,
      }));

    return paginate(rows, total, query.page, query.pageSize);
  }

  /**
   * Parent-first inventory projection. The parent page is paginated by product, while every
   * variant is loaded underneath each returned product so aggregated and dormant stock stays visible.
   */
  async productsOverview(query: InventoryQueryDto, auth: AuthContext) {
    const storeId = this.resolveStore(auth, query.storeId);
    const where: Prisma.ProductWhereInput = {};
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.search) {
      where.OR = [
        { name: { contains: query.search } },
        { baseSku: { contains: query.search } },
        { variants: { some: { sku: { contains: query.search } } } },
      ];
    }

    let filteredProductIds: string[] | undefined;
    if (query.lowStockOnly === 'true') {
      const lowStockProducts = await this.prisma.$queryRaw<Array<{ productId: string }>>`
        SELECT pv.productId
        FROM ProductVariant pv
        LEFT JOIN InventoryBalance ib ON ib.variantId = pv.id AND ib.storeId = ${storeId}
        GROUP BY pv.productId
        HAVING SUM(COALESCE(ib.onHand, 0) - COALESCE(ib.reserved, 0)) BETWEEN 1 AND ${LOW_STOCK_THRESHOLD}
      `;
      filteredProductIds = lowStockProducts.map((row) => row.productId);
    }

    if (query.inStockOnly === 'true') {
      const inStockProducts = await this.prisma.$queryRaw<Array<{ productId: string }>>`
        SELECT DISTINCT pv.productId
        FROM ProductVariant pv
        JOIN InventoryBalance ib ON ib.variantId = pv.id
        WHERE ib.storeId = ${storeId} AND ib.onHand - ib.reserved > 0
      `;
      const inStockIds = inStockProducts.map((row) => row.productId);
      filteredProductIds = filteredProductIds
        ? filteredProductIds.filter((id) => inStockIds.includes(id))
        : inStockIds;
    }
    if (filteredProductIds) where.id = { in: filteredProductIds };

    const { skip, take } = pageArgs(query);
    const [products, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        include: {
          images: { where: { isPrimary: true }, take: 1, select: { url: true } },
          variants: {
            orderBy: { sku: 'asc' },
            include: {
              attributeValues: { include: { attributeValue: { include: { attribute: true } } } },
              balances: { where: { storeId } },
              cost: { select: { averageCost: true } },
            },
          },
        },
        orderBy: { name: 'asc' },
        skip,
        take,
      }),
      this.prisma.product.count({ where }),
    ]);

    const items = products.map((product) => {
      const variants = product.variants.map((variant) => {
        const balance = variant.balances[0];
        return {
          variantId: variant.id,
          sku: variant.sku,
          status: variant.status,
          attributes: variant.attributeValues
            .map((link) => ({ name: link.attributeValue.attribute.name, value: link.attributeValue.value }))
            .sort((a, b) => a.name.localeCompare(b.name)),
          onHand: balance?.onHand ?? 0,
          reserved: balance?.reserved ?? 0,
          available: Math.max(0, (balance?.onHand ?? 0) - (balance?.reserved ?? 0)),
          withCourier: balance?.withCourier ?? 0,
          inTransitOut: balance?.inTransitOut ?? 0,
          damaged: balance?.damaged ?? 0,
          awaitingInspection: balance?.awaitingInspection ?? 0,
          averageCost: variant.cost?.averageCost?.toString() ?? null,
        };
      });
      const totalFor = (key: 'onHand' | 'reserved' | 'available' | 'withCourier' | 'inTransitOut' | 'damaged' | 'awaitingInspection') =>
        variants.reduce((sum, variant) => sum + variant[key], 0);
      return {
        productId: product.id,
        productName: product.name,
        baseSku: product.baseSku,
        status: product.status,
        image: product.images[0]?.url ?? null,
        variantCount: variants.length,
        totals: {
          onHand: totalFor('onHand'),
          reserved: totalFor('reserved'),
          available: totalFor('available'),
          withCourier: totalFor('withCourier'),
          inTransitOut: totalFor('inTransitOut'),
          damaged: totalFor('damaged'),
          awaitingInspection: totalFor('awaitingInspection'),
        },
        variants,
      };
    });

    return paginate(items, total, query.page, query.pageSize);
  }

  async summary(auth: AuthContext, requestedStoreId?: string) {
    const storeId = this.resolveStore(auth, requestedStoreId);
    const [aggregate, lowStockRows, stockValueRows, skuCount] = await this.prisma.$transaction([
      this.prisma.inventoryBalance.aggregate({
        where: { storeId },
        _sum: {
          onHand: true,
          reserved: true,
          damaged: true,
          awaitingInspection: true,
          withCourier: true,
          inTransitOut: true,
        },
      }),
      this.prisma.$queryRaw<Array<{ count: bigint | number }>>`
        SELECT COUNT(*) AS \`count\`
        FROM \`InventoryBalance\` ib
        JOIN \`ProductVariant\` pv ON pv.\`id\` = ib.\`variantId\`
        WHERE ib.\`storeId\` = ${storeId}
          AND pv.\`status\` = 'ACTIVE'
          AND ib.\`onHand\` - ib.\`reserved\` > 0
          AND ib.\`onHand\` - ib.\`reserved\` <= ${LOW_STOCK_THRESHOLD}
      `,
      this.prisma.$queryRaw<Array<{ value: string | null }>>`
        SELECT SUM(ib.\`onHand\` * COALESCE(vc.\`averageCost\`, 0)) AS \`value\`
        FROM \`InventoryBalance\` ib
        LEFT JOIN \`VariantCost\` vc ON vc.\`variantId\` = ib.\`variantId\`
        WHERE ib.\`storeId\` = ${storeId}
      `,
      this.prisma.inventoryBalance.count({ where: { storeId, onHand: { gt: 0 } } }),
    ]);

    const onHand = aggregate._sum.onHand ?? 0;
    const reserved = aggregate._sum.reserved ?? 0;
    return {
      storeId,
      onHand,
      reserved,
      available: Math.max(0, onHand - reserved),
      damaged: aggregate._sum.damaged ?? 0,
      awaitingInspection: aggregate._sum.awaitingInspection ?? 0,
      withCourier: aggregate._sum.withCourier ?? 0,
      inTransitOut: aggregate._sum.inTransitOut ?? 0,
      lowStockCount: Number(lowStockRows[0]?.count ?? 0),
      lowStockThreshold: LOW_STOCK_THRESHOLD,
      activeSkusWithStock: skuCount,
      stockValue: stockValueRows[0]?.value ?? '0',
    };
  }

  async movements(query: MovementQueryDto, auth: AuthContext) {
    const storeId = this.resolveStore(auth, query.storeId);
    const where: Prisma.InventoryMovementWhereInput = {
      storeId,
      ...(query.variantId ? { variantId: query.variantId } : {}),
      ...(query.type ? { type: query.type as Prisma.EnumInventoryMovementTypeFilter['equals'] } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
    };
    if (query.search) {
      where.OR = [
        { variant: { sku: { contains: query.search } } },
        { variant: { product: { name: { contains: query.search } } } },
        { note: { contains: query.search } },
      ];
    }
    const { skip, take } = pageArgs(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.inventoryMovement.findMany({
        where,
        include: {
          variant: {
            select: {
              id: true,
              sku: true,
              product: { select: { id: true, name: true, baseSku: true } },
            },
          },
          store: { select: { id: true, name: true, code: true } },
        },
        orderBy: orderBy(query.sortBy, query.sortDir, ['createdAt'] as const, 'createdAt'),
        skip,
        take,
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  }

  async createAdjustment(dto: CreateAdjustmentDto, auth: AuthContext, requestedStoreId?: string) {
    const storeId = this.storeContext.requireActiveStore(auth, requestedStoreId);
    const reference = await this.sequence.nextFormatted('ADJ', ymdCompact());
    const variantIds = Array.from(new Set(dto.items.map((item) => item.variantId)));
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds } },
      select: { id: true, sku: true },
    });
    if (variants.length !== variantIds.length) throw Errors.validation('One or more variants do not exist');

    const adjustment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.stockAdjustment.create({
        data: {
          reference,
          storeId,
          reason: dto.reason,
          note: dto.note ?? null,
          createdById: auth.userId,
          items: {
            create: dto.items.map((item) => ({
              variantId: item.variantId,
              direction: item.direction,
              quantity: item.quantity,
              note: item.note ?? null,
            })),
          },
        },
      });

      for (const item of dto.items) {
        const ref = {
          type: 'StockAdjustment',
          id: created.id,
          note: dto.note ?? `${dto.reason} adjustment ${reference}`,
          createdById: auth.userId,
        };
        if (dto.reason === 'DAMAGE' && item.direction === 'OUT') {
          await this.ledger.damage(tx, storeId, item.variantId, item.quantity, ref);
        } else if (item.direction === 'IN') {
          await this.ledger.adjustmentIn(tx, storeId, item.variantId, item.quantity, ref);
        } else {
          await this.ledger.adjustmentOut(tx, storeId, item.variantId, item.quantity, ref);
        }
      }
      return created;
    });

    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'StockAdjustment',
      entityId: adjustment.id,
      storeId,
      after: { reference, reason: dto.reason, items: dto.items },
    });
    return this.prisma.stockAdjustment.findUnique({
      where: { id: adjustment.id },
      include: { items: { include: { variant: { select: { sku: true } } } } },
    });
  }

  async listAdjustments(auth: AuthContext, requestedStoreId?: string, page = 1, pageSize = 20) {
    const storeId = this.storeContext.requireActiveStore(auth, requestedStoreId);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.stockAdjustment.findMany({
        where: { storeId },
        include: {
          items: {
            include: {
              variant: { select: { sku: true, product: { select: { name: true } } } },
            },
          },
        },
        orderBy: { appliedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.stockAdjustment.count({ where: { storeId } }),
    ]);
    return paginate(items, total, page, pageSize);
  }

  async variantDetail(variantId: string, auth: AuthContext) {
    const activeStoreId = this.storeContext.requireActiveStore(auth);
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      include: {
        product: { select: { id: true, name: true, baseSku: true } },
        attributeValues: { include: { attributeValue: { include: { attribute: true } } } },
        cost: true,
      },
    });
    if (!variant) throw Errors.notFound('Variant');
    const balances = await this.prisma.inventoryBalance.findMany({
      where: auth.businessWide
        ? { variantId }
        : { variantId, storeId: { in: auth.stores.map((store) => store.id) } },
      include: { store: { select: { id: true, name: true, code: true } } },
    });
    const visible = auth.businessWide ? balances : balances.filter((b) => b.storeId === activeStoreId);
    return {
      variant: {
        id: variant.id,
        sku: variant.sku,
        product: variant.product,
        attributes: variant.attributeValues.map((link) => ({
          attribute: link.attributeValue.attribute.name,
          value: link.attributeValue.value,
        })),
        averageCost: variant.cost?.averageCost ?? null,
      },
      balances: visible.map((balance) => ({
        ...balance,
        storeName: balance.store.name,
        storeCode: balance.store.code,
        available: Math.max(0, balance.onHand - balance.reserved),
      })),
    };
  }
}
