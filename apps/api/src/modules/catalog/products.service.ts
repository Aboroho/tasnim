import { Injectable } from '@nestjs/common';
import { Prisma, ProductStatus } from '@prisma/client';
import { buildVariantSku, normalizeBaseSku } from '@tasnim/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BusinessException, Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import { StoreContextService } from '../../common/services/store-context.service';
import { orderBy, pageArgs, paginate } from '../../common/dto/pagination.dto';
import { cost, money } from '../../common/money/money';
import type { AuthContext } from '../../common/auth/auth.types';
import type {
  CreateProductDto,
  ProductQueryDto,
  SellableProductQueryDto,
  UpdateProductDto,
  VariantPreviewDto,
} from './dto/catalog.dto';
import {
  buildCombinations,
  duplicateSkuError,
  loadAttributes,
  validateVariantSelection,
} from './catalog.utils';

const LOW_STOCK_THRESHOLD = 3;

const PRODUCT_LIST_INCLUDE = {
  images: { orderBy: { sortOrder: 'asc' as const } },
  category: { select: { id: true, name: true } },
  brand: { select: { id: true, name: true } },
  _count: { select: { variants: true } },
} satisfies Prisma.ProductInclude;

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storeContext: StoreContextService,
  ) {}

  private effectivePrice(product: { sellingPrice: Prisma.Decimal; discountPrice: Prisma.Decimal | null }, variantPrice?: Prisma.Decimal | null) {
    return variantPrice ?? product.discountPrice ?? product.sellingPrice;
  }

  async list(query: ProductQueryDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const where: Prisma.ProductWhereInput = {};
    if (query.search) {
      where.OR = [
        { name: { contains: query.search } },
        { baseSku: { contains: query.search } },
        { variants: { some: { sku: { contains: query.search } } } },
      ];
    }
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.brandId) where.brandId = query.brandId;
    if (query.status) where.status = query.status;
    else if (query.includeArchived !== 'true') where.status = { not: 'ARCHIVED' };

    if (query.inStock === 'true') {
      const variantRows = await this.prisma.$queryRaw<Array<{ productId: string }>>`
        SELECT DISTINCT pv.\`productId\`
        FROM \`InventoryBalance\` ib
        JOIN \`ProductVariant\` pv ON pv.\`id\` = ib.\`variantId\`
        WHERE ib.\`storeId\` = ${storeId}
          AND ib.\`onHand\` - ib.\`reserved\` > 0
          AND pv.\`status\` = 'ACTIVE'
      `;
      where.id = { in: variantRows.map((row) => row.productId) };
    }

    const { skip, take } = pageArgs(query);
    const [products, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        include: PRODUCT_LIST_INCLUDE,
        orderBy: orderBy(query.sortBy, query.sortDir, ['name', 'baseSku', 'createdAt', 'updatedAt'] as const, 'createdAt'),
        skip,
        take,
      }),
      this.prisma.product.count({ where }),
    ]);

    const productIds = products.map((product) => product.id);
    const variants = productIds.length
      ? await this.prisma.productVariant.findMany({
          where: { productId: { in: productIds } },
          select: { id: true, productId: true, status: true },
        })
      : [];
    const variantIds = variants.map((variant) => variant.id);
    const balances = variantIds.length
      ? await this.prisma.inventoryBalance.groupBy({
          by: ['variantId', 'storeId'],
          where: { variantId: { in: variantIds } },
          _sum: { onHand: true, reserved: true, damaged: true, awaitingInspection: true, withCourier: true },
        })
      : [];

    const stockByProduct = new Map<string, { storeOnHand: number; storeAvailable: number; totalAvailable: number }>();
    for (const variant of variants) {
      const entry = stockByProduct.get(variant.productId) ?? {
        storeOnHand: 0,
        storeAvailable: 0,
        totalAvailable: 0,
      };
      for (const balance of balances.filter((row) => row.variantId === variant.id)) {
        const onHand = balance._sum.onHand ?? 0;
        const reserved = balance._sum.reserved ?? 0;
        const available = Math.max(0, onHand - reserved);
        if (balance.storeId === storeId) {
          entry.storeOnHand += onHand;
          entry.storeAvailable += available;
        }
        entry.totalAvailable += available;
      }
      stockByProduct.set(variant.productId, entry);
    }

    const items = products.map((product) => {
      const stock = stockByProduct.get(product.id) ?? { storeOnHand: 0, storeAvailable: 0, totalAvailable: 0 };
      return {
        id: product.id,
        name: product.name,
        baseSku: product.baseSku,
        description: product.description,
        status: product.status,
        sellingPrice: product.sellingPrice,
        discountPrice: product.discountPrice,
        category: product.category,
        brand: product.brand,
        primaryImage: product.images.find((image) => image.isPrimary)?.url ?? product.images[0]?.url ?? null,
        variantCount: product._count.variants,
        stock: { ...stock, lowStock: stock.storeAvailable <= LOW_STOCK_THRESHOLD },
        createdAt: product.createdAt,
        updatedAt: product.updatedAt,
      };
    });

    return paginate(items, total, query.page, query.pageSize);
  }

  async detail(id: string, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        images: { orderBy: { sortOrder: 'asc' } },
        category: { select: { id: true, name: true } },
        brand: { select: { id: true, name: true } },
        attributes: {
          orderBy: { sortOrder: 'asc' },
          include: {
            attribute: {
              include: { values: { orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }] } },
            },
          },
        },
        variants: {
          orderBy: { sku: 'asc' },
          include: {
            attributeValues: {
              include: { attributeValue: { include: { attribute: true } } },
            },
            balances: {
              include: { store: { select: { id: true, name: true, code: true } } },
            },
            _count: { select: { orderItems: true, purchaseItems: true } },
          },
        },
      },
    });
    if (!product) throw Errors.notFound('Product');

    const visibleStores = auth.businessWide
      ? null
      : new Set([storeId, ...auth.stores.map((store) => store.id)]);
    const variants = product.variants.map((variant) => {
      const balances = variant.balances
        .filter((balance) => !visibleStores || visibleStores.has(balance.storeId))
        .map((balance) => ({
          storeId: balance.storeId,
          storeName: balance.store.name,
          storeCode: balance.store.code,
          onHand: balance.onHand,
          reserved: balance.reserved,
          available: Math.max(0, balance.onHand - balance.reserved),
          damaged: balance.damaged,
          awaitingInspection: balance.awaitingInspection,
          withCourier: balance.withCourier,
          inTransitOut: balance.inTransitOut,
        }));
      const activeStoreBalance = balances.find((balance) => balance.storeId === storeId);
      return {
        id: variant.id,
        sku: variant.sku,
        barcode: variant.barcode,
        price: variant.price,
        effectivePrice: this.effectivePrice(product, variant.price),
        purchaseCost: variant.purchaseCost,
        status: variant.status,
        imageUrl: variant.imageUrl,
        attributeValues: variant.attributeValues
          .map((link) => ({
            attributeId: link.attributeValue.attribute.id,
            attributeName: link.attributeValue.attribute.name,
            attributeValueId: link.attributeValueId,
            value: link.attributeValue.value,
          }))
          .sort((a, b) => a.attributeName.localeCompare(b.attributeName)),
        balances,
        availableInActiveStore: activeStoreBalance?.available ?? 0,
        orderItemCount: variant._count.orderItems,
        purchaseItemCount: variant._count.purchaseItems,
      };
    });

    return {
      id: product.id,
      name: product.name,
      baseSku: product.baseSku,
      description: product.description,
      status: product.status,
      sellingPrice: product.sellingPrice,
      discountPrice: product.discountPrice,
      category: product.category,
      brand: product.brand,
      images: product.images,
      attributes: product.attributes.map((link) => ({
        id: link.attribute.id,
        name: link.attribute.name,
        code: link.attribute.code,
        sortOrder: link.sortOrder,
        values: link.attribute.values.map((value) => ({
          id: value.id,
          value: value.value,
          isActive: value.isActive,
        })),
      })),
      variants,
      variantCount: variants.length,
      metadata: product.metadata,
      archivedAt: product.archivedAt,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }

  /** Ecommerce-style picker data: only sellable variants with store availability. */
  async sellable(query: SellableProductQueryDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const where: Prisma.ProductWhereInput = {
      status: 'ACTIVE',
      variants: { some: { status: 'ACTIVE' } },
    };
    if (query.search) {
      where.OR = [
        { name: { contains: query.search } },
        { baseSku: { contains: query.search } },
        { brand: { name: { contains: query.search } } },
        { variants: { some: { sku: { contains: query.search } } } },
      ];
    }
    if (query.categoryId) where.categoryId = query.categoryId;

    const { skip, take } = pageArgs(query);
    const [products, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        include: {
          images: { orderBy: { sortOrder: 'asc' } },
          category: { select: { id: true, name: true } },
          brand: { select: { id: true, name: true } },
          attributes: {
            orderBy: { sortOrder: 'asc' },
            include: {
              attribute: {
                include: {
                  values: {
                    where: { isActive: true },
                    orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }],
                  },
                },
              },
            },
          },
          variants: {
            where: { status: 'ACTIVE' },
            include: {
              attributeValues: { include: { attributeValue: { include: { attribute: true } } } },
              balances: { where: { storeId } },
            },
          },
        },
        orderBy: { name: 'asc' },
        skip,
        take,
      }),
      this.prisma.product.count({ where }),
    ]);

    const items = products
      .map((product) => {
        const variants = product.variants
          .map((variant) => {
            const balance = variant.balances[0];
            const available = balance ? Math.max(0, balance.onHand - balance.reserved) : 0;
            return {
              id: variant.id,
              sku: variant.sku,
              price: variant.price,
              effectivePrice: this.effectivePrice(product, variant.price),
              imageUrl: variant.imageUrl,
              available,
              attributeValues: variant.attributeValues.map((link) => ({
                attributeId: link.attributeValue.attribute.id,
                attributeName: link.attributeValue.attribute.name,
                attributeValueId: link.attributeValueId,
                value: link.attributeValue.value,
              })),
            };
          })
          .filter((variant) => query.inStockOnly !== 'true' || variant.available > 0);
        return {
          id: product.id,
          name: product.name,
          baseSku: product.baseSku,
          category: product.category,
          brand: product.brand,
          primaryImage: product.images.find((image) => image.isPrimary)?.url ?? product.images[0]?.url ?? null,
          sellingPrice: product.sellingPrice,
          discountPrice: product.discountPrice,
          attributes: product.attributes.map((link) => ({
            id: link.attribute.id,
            name: link.attribute.name,
            values: link.attribute.values.map((value) => ({ id: value.id, value: value.value })),
          })),
          variants,
          available: variants.reduce((sum, variant) => sum + variant.available, 0),
        };
      })
      .filter((product) => product.variants.length > 0 && (query.inStockOnly !== 'true' || product.available > 0));

    return paginate(items, total, query.page, query.pageSize);
  }

  async previewCombinations(dto: VariantPreviewDto) {
    const baseSku = normalizeBaseSku(dto.baseSku);
    const attributes = await loadAttributes(this.prisma, dto.attributeIds);
    const combinations = buildCombinations(baseSku, attributes);
    const skus = combinations.map((combination) => combination.sku);
    const existing = skus.length
      ? await this.prisma.productVariant.findMany({
          where: { sku: { in: skus } },
          select: { sku: true },
        })
      : [];
    const baseSkuExists = await this.prisma.product.findUnique({
      where: { baseSku },
      select: { id: true },
    });
    return {
      baseSku,
      attributes: attributes.map((attribute) => ({
        id: attribute.id,
        name: attribute.name,
        values: attribute.values.map((value) => ({ id: value.id, value: value.value })),
      })),
      combinations: combinations.map((combination) => ({
        attributeValueIds: combination.attributeValueIds,
        values: combination.values,
        sku: combination.sku,
        skuConflict: existing.some((entry) => entry.sku === combination.sku),
      })),
      baseSkuConflict: Boolean(baseSkuExists),
      conflictCount: existing.length,
    };
  }

  async create(dto: CreateProductDto, auth: AuthContext) {
    const baseSku = normalizeBaseSku(dto.baseSku);
    if (!baseSku) throw Errors.validation('Base SKU is required');

    const [existingBase, category] = await Promise.all([
      this.prisma.product.findUnique({ where: { baseSku }, select: { id: true } }),
      this.prisma.category.findUnique({ where: { id: dto.categoryId }, select: { id: true } }),
    ]);
    const brand = dto.brandId
      ? await this.prisma.brand.findUnique({ where: { id: dto.brandId }, select: { id: true } })
      : null;
    if (existingBase) throw Errors.conflict('A product with this base SKU already exists', 'DUPLICATE_BASE_SKU');
    if (!category) throw Errors.validation('Category does not exist');
    if (dto.brandId && !brand) throw Errors.validation('Brand does not exist');

    const attributes = await loadAttributes(this.prisma, dto.attributeIds);
    const attributeIds = attributes.map((attribute) => attribute.id);
    const valueToAttribute = new Map<string, string>();
    for (const attribute of attributes) {
      for (const value of attribute.values) valueToAttribute.set(value.id, attribute.id);
    }

    const seenSkus = new Set<string>();
    const seenBarcodes = new Set<string>();
    const variantData = dto.variants.map((variant) => {
      const selection = validateVariantSelection(variant.attributeValueIds, attributes);
      const sku = (variant.sku?.trim() || buildVariantSku(baseSku, selection.values)).trim();
      if (!sku) throw Errors.validation('Variant SKU cannot be empty');
      const normalized = sku.toLowerCase();
      if (seenSkus.has(normalized)) throw duplicateSkuError([sku]);
      seenSkus.add(normalized);
      if (variant.barcode) {
        if (seenBarcodes.has(variant.barcode)) {
          throw Errors.conflict(`Duplicate barcode in request: ${variant.barcode}`, 'DUPLICATE_BARCODE');
        }
        seenBarcodes.add(variant.barcode);
      }
      return { variant, selection, sku };
    });

    // Validate combinations do not repeat the same attribute-value set.
    const combinationKeys = new Set<string>();
    for (const entry of variantData) {
      const key = [...entry.selection.attributeValueIds].sort().join('|');
      if (combinationKeys.has(key)) {
        throw Errors.validation('Duplicate attribute combination in variants');
      }
      combinationKeys.add(key);
    }

    const skus = variantData.map((entry) => entry.sku);
    const skuConflicts = await this.prisma.productVariant.findMany({
      where: { sku: { in: skus } },
      select: { sku: true },
    });
    const barcodeConflicts = seenBarcodes.size
      ? await this.prisma.productVariant.findMany({
          where: { barcode: { in: Array.from(seenBarcodes) } },
          select: { barcode: true },
        })
      : [];
    if (skuConflicts.length) throw duplicateSkuError(skuConflicts.map((entry) => entry.sku));
    if (barcodeConflicts.length) {
      throw Errors.conflict('One or more barcodes are already in use', 'DUPLICATE_BARCODE', {
        barcodes: barcodeConflicts.map((entry) => entry.barcode),
      });
    }

    const images = (dto.images ?? []).map((image, index) => ({
      url: image.url,
      altText: image.altText ?? null,
      isPrimary: image.isPrimary ?? index === 0,
      sortOrder: image.sortOrder ?? index,
    }));
    if (images.filter((image) => image.isPrimary).length > 1) {
      images.forEach((image, index) => {
        image.isPrimary = index === 0;
      });
    }

    const product = await this.prisma.product.create({
      data: {
        name: dto.name.trim(),
        baseSku,
        description: dto.description ?? null,
        categoryId: dto.categoryId,
        brandId: dto.brandId ?? null,
        sellingPrice: money(dto.sellingPrice),
        discountPrice: dto.discountPrice ? money(dto.discountPrice) : null,
        status: dto.status ?? 'DRAFT',
        createdById: auth.userId,
        metadata: (dto.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
        images: images.length ? { create: images } : undefined,
        attributes: {
          create: attributes.map((attribute) => ({
            attributeId: attribute.id,
            sortOrder: attributeIds.indexOf(attribute.id),
          })),
        },
        variants: {
          create: variantData.map((entry) => ({
            sku: entry.sku,
            price: entry.variant.price ? money(entry.variant.price) : null,
            purchaseCost: entry.variant.purchaseCost ? cost(entry.variant.purchaseCost) : null,
            barcode: entry.variant.barcode ?? null,
            status: entry.variant.status ?? 'ACTIVE',
            imageUrl: entry.variant.imageUrl ?? null,
            attributeValues: {
              create: entry.selection.attributeValueIds.map((attributeValueId) => ({
                attributeId: valueToAttribute.get(attributeValueId)!,
                attributeValueId,
              })),
            },
          })),
        },
      },
      select: { id: true, name: true, baseSku: true, status: true },
    });

    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'Product',
      entityId: product.id,
      after: {
        name: product.name,
        baseSku: product.baseSku,
        variants: variantData.map((entry) => ({ sku: entry.sku, values: entry.selection.values })),
      },
    });
    return this.detail(product.id, auth);
  }

  async update(id: string, dto: UpdateProductDto, auth: AuthContext) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { _count: { select: { variants: true } }, images: true },
    });
    if (!product) throw Errors.notFound('Product');

    if (dto.baseSku !== undefined) {
      const baseSku = normalizeBaseSku(dto.baseSku);
      if (baseSku !== product.baseSku) {
        if (product._count.variants > 0) {
          throw Errors.conflict(
            'Base SKU cannot change after variants exist because it anchors historical SKUs',
            'BASE_SKU_IMMUTABLE',
          );
        }
        const duplicate = await this.prisma.product.findUnique({ where: { baseSku }, select: { id: true } });
        if (duplicate) throw Errors.conflict('A product with this base SKU already exists', 'DUPLICATE_BASE_SKU');
      }
    }
    if (dto.categoryId) {
      const category = await this.prisma.category.findUnique({ where: { id: dto.categoryId } });
      if (!category) throw Errors.validation('Category does not exist');
    }
    if (dto.brandId) {
      const brand = await this.prisma.brand.findUnique({ where: { id: dto.brandId } });
      if (!brand) throw Errors.validation('Brand does not exist');
    }
    const sellingPrice = dto.sellingPrice === undefined ? product.sellingPrice : money(dto.sellingPrice);
    const discountPrice =
      dto.discountPrice === undefined ? product.discountPrice : dto.discountPrice ? money(dto.discountPrice) : null;
    if (discountPrice && discountPrice.greaterThanOrEqualTo(sellingPrice)) {
      throw Errors.validation('Discount price must be lower than the selling price');
    }

    const images = dto.images
      ? (() => {
          const mapped = dto.images!.map((image, index) => ({
            url: image.url,
            altText: image.altText ?? null,
            isPrimary: image.isPrimary ?? index === 0,
            sortOrder: image.sortOrder ?? index,
          }));
          if (mapped.filter((image) => image.isPrimary).length > 1) {
            mapped.forEach((image, index) => {
              image.isPrimary = index === 0;
            });
          }
          return mapped;
        })()
      : null;

    await this.prisma.$transaction(async (tx) => {
      if (images) {
        await tx.productImage.deleteMany({ where: { productId: id } });
      }
      await tx.product.update({
        where: { id },
        data: {
          ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
          ...(dto.description === undefined ? {} : { description: dto.description }),
          ...(dto.categoryId === undefined ? {} : { categoryId: dto.categoryId }),
          ...(dto.brandId === undefined ? {} : { brandId: dto.brandId }),
          ...(dto.sellingPrice === undefined ? {} : { sellingPrice }),
          ...(dto.discountPrice === undefined ? {} : { discountPrice }),
          ...(dto.status === undefined ? {} : { status: dto.status as ProductStatus, archivedAt: null }),
          ...(dto.baseSku === undefined ? {} : { baseSku: normalizeBaseSku(dto.baseSku) }),
          ...(dto.metadata === undefined ? {} : { metadata: dto.metadata as Prisma.InputJsonValue }),
          ...(images ? { images: { create: images } } : {}),
        },
      });
    });

    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'Product',
      entityId: id,
      before: {
        name: product.name,
        sellingPrice: product.sellingPrice.toString(),
        discountPrice: product.discountPrice?.toString() ?? null,
        status: product.status,
      },
      after: {
        name: dto.name,
        sellingPrice: dto.sellingPrice,
        discountPrice: dto.discountPrice,
        status: dto.status,
        images: images?.map((image) => image.url),
      },
    });
    return this.detail(id, auth);
  }

  async archive(id: string, reason: string | undefined, auth: AuthContext) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) throw Errors.notFound('Product');
    if (product.status === 'ARCHIVED') return this.detail(id, auth);
    await this.prisma.product.update({
      where: { id },
      data: { status: 'ARCHIVED', archivedAt: new Date() },
    });
    await this.audit.recordAuth(auth, {
      action: 'ARCHIVE',
      entityType: 'Product',
      entityId: id,
      reason: reason ?? null,
      before: { status: product.status },
      after: { status: 'ARCHIVED' },
    });
    return this.detail(id, auth);
  }

  async restore(id: string, auth: AuthContext) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) throw Errors.notFound('Product');
    await this.prisma.product.update({
      where: { id },
      data: { status: 'DRAFT', archivedAt: null },
    });
    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'Product',
      entityId: id,
      reason: 'Restored from archive',
      before: { status: 'ARCHIVED' },
      after: { status: 'DRAFT' },
    });
    return this.detail(id, auth);
  }

  /**
   * Permanent deletion is allowed only when no business record references the
   * product. Historical integrity wins over convenience.
   */
  async remove(id: string, auth: AuthContext) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { variants: { select: { id: true } } },
    });
    if (!product) throw Errors.notFound('Product');
    const variantIds = product.variants.map((variant) => variant.id);

    const [orderItems, purchaseItems, movements, returnItems, exchangeItems, balances, receipts] =
      await this.prisma.$transaction([
        this.prisma.orderItem.count({ where: { OR: [{ productId: id }, { variantId: { in: variantIds } }] } }),
        this.prisma.purchaseItem.count({ where: { variantId: { in: variantIds } } }),
        this.prisma.inventoryMovement.count({ where: { variantId: { in: variantIds } } }),
        this.prisma.returnItem.count({ where: { variantId: { in: variantIds } } }),
        this.prisma.exchangeItem.count({ where: { variantId: { in: variantIds } } }),
        this.prisma.inventoryBalance.findMany({
          where: {
            variantId: { in: variantIds },
            OR: [
              { onHand: { gt: 0 } },
              { reserved: { gt: 0 } },
              { damaged: { gt: 0 } },
              { awaitingInspection: { gt: 0 } },
              { withCourier: { gt: 0 } },
              { inTransitOut: { gt: 0 } },
            ],
          },
          select: { id: true },
        }),
        this.prisma.purchaseReceiptItem.count({ where: { variantId: { in: variantIds } } }),
      ]);

    const references =
      orderItems + purchaseItems + movements + returnItems + exchangeItems + balances.length + receipts;
    if (references > 0) {
      throw new BusinessException(
        'PRODUCT_IN_USE',
        'This product has stock or transaction history and cannot be deleted. Archive it instead.',
        409,
        {
          orderItems,
          purchaseItems,
          movements,
          returnItems,
          exchangeItems,
          stockRecords: balances.length,
          receipts,
        },
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.variantCostLedgerEntry.deleteMany({ where: { variantId: { in: variantIds } } });
      await tx.variantCost.deleteMany({ where: { variantId: { in: variantIds } } });
      await tx.product.delete({ where: { id } });
    });

    await this.audit.recordAuth(auth, {
      action: 'DELETE',
      entityType: 'Product',
      entityId: id,
      before: { name: product.name, baseSku: product.baseSku },
    });
    return { deleted: true };
  }
}
