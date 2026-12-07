import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BusinessException, Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import { SequenceService } from '../../common/services/sequence.service';
import { StoreContextService } from '../../common/services/store-context.service';
import { orderBy, pageArgs, paginate } from '../../common/dto/pagination.dto';
import { allocate, add, compare, multiply, round, subtract } from '../../common/money/decimal-string';
import { cost, money } from '../../common/money/money';
import { InventoryLedgerService } from '../inventory/inventory-ledger.service';
import { VariantCostService } from '../inventory/variant-cost.service';
import { AccountingService } from '../accounting/accounting.service';
import type { AuthContext } from '../../common/auth/auth.types';
import type {
  AdditionalCostInputDto,
  CreatePurchaseDto,
  PurchaseQueryDto,
  ReceivePurchaseDto,
  UpdatePurchaseDto,
} from './dto/purchase.dto';
import { ymdCompact } from '../../common/utils/date';

const PURCHASE_INCLUDE = {
  supplier: { select: { id: true, name: true, phone: true } },
  store: { select: { id: true, name: true, code: true } },
  items: {
    include: {
      variant: {
        select: {
          id: true,
          sku: true,
          product: { select: { id: true, name: true, baseSku: true } },
        },
      },
      allocations: true,
    },
  },
  additionalCosts: { include: { allocations: true } },
  receipts: {
    orderBy: { receivedAt: 'desc' as const },
    include: {
      items: {
        include: { variant: { select: { id: true, sku: true } } },
      },
    },
  },
} satisfies Prisma.PurchaseInclude;

interface NormalizedItem {
  variantId: string;
  quantity: number;
  unitCost: string;
  lineTotal: string;
}

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
    private readonly variantCost: VariantCostService,
    private readonly storeContext: StoreContextService,
    private readonly audit: AuditService,
    private readonly sequence: SequenceService,
    private readonly accounting: AccountingService,
  ) {}

  async list(query: PurchaseQueryDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const where: Prisma.PurchaseWhereInput = {
      storeId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.from || query.to
        ? {
            purchaseDate: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
    };
    if (query.search) {
      where.OR = [
        { reference: { contains: query.search } },
        { supplier: { name: { contains: query.search } } },
        { items: { some: { variant: { sku: { contains: query.search } } } } },
      ];
    }
    const { skip, take } = pageArgs(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.purchase.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true } },
          _count: { select: { items: true, receipts: true } },
        },
        orderBy: orderBy(query.sortBy, query.sortDir, ['purchaseDate', 'createdAt', 'reference'] as const, 'purchaseDate'),
        skip,
        take,
      }),
      this.prisma.purchase.count({ where }),
    ]);
    return paginate(
      items.map((purchase) => ({
        ...purchase,
        itemCount: purchase._count.items,
        receiptCount: purchase._count.receipts,
      })),
      total,
      query.page,
      query.pageSize,
    );
  }

  async detail(id: string, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const purchase = await this.prisma.purchase.findUnique({ where: { id }, include: PURCHASE_INCLUDE });
    if (!purchase) throw Errors.notFound('Purchase');
    if (purchase.storeId !== storeId && !auth.businessWide) throw Errors.storeForbidden();
    return purchase;
  }

  private async normalizeItems(
    client: Prisma.TransactionClient | PrismaService,
    items: Array<{ variantId: string; quantity: number; unitCost: string }>,
  ): Promise<NormalizedItem[]> {
    const variantIds = items.map((item) => item.variantId);
    if (new Set(variantIds).size !== variantIds.length) {
      throw Errors.validation('Each variant can appear only once in a purchase');
    }
    const variants = await client.productVariant.findMany({
      where: { id: { in: variantIds } },
      select: { id: true, sku: true, status: true },
    });
    if (variants.length !== variantIds.length) throw Errors.validation('One or more variants do not exist');
    if (variants.some((variant) => variant.status === 'ARCHIVED')) {
      throw Errors.validation('Archived variants cannot be purchased');
    }
    return items.map((item) => ({
      variantId: item.variantId,
      quantity: item.quantity,
      unitCost: round(item.unitCost, 6),
      lineTotal: round(multiply(item.unitCost, String(item.quantity)), 2),
    }));
  }

  private async createCostRows(
    tx: Prisma.TransactionClient,
    purchaseId: string,
    items: Array<{ id: string; variantId: string; quantity: number; lineTotal: Prisma.Decimal }>,
    input: AdditionalCostInputDto,
  ): Promise<string> {
    const basis = input.allocationBasis ?? 'EXTENDED_VALUE';
    let weights: string[];
    if (basis === 'EXTENDED_VALUE') weights = items.map((item) => item.lineTotal.toString());
    else if (basis === 'QUANTITY') weights = items.map((item) => String(item.quantity));
    else if (basis === 'EQUAL') weights = items.map(() => '1');
    else weights = [];

    let allocations: Array<{ purchaseItemId: string; amount: string }>;
    if (basis === 'DIRECT') {
      if (!input.allocations?.length) {
        throw Errors.validation('Direct allocation requires an amount for each purchase line');
      }
      const sum = add(...input.allocations.map((entry) => entry.amount));
      if (compare(sum, input.amount) !== 0) {
        throw Errors.validation('Direct allocation amounts must add up to the cost amount');
      }
      allocations = input.allocations.map((entry) => {
        const item = items.find((candidate) => candidate.variantId === entry.variantId);
        if (!item) throw Errors.validation('Direct allocation references an unknown purchase line');
        return { purchaseItemId: item.id, amount: round(entry.amount, 2) };
      });
    } else {
      const shares = allocate(round(input.amount, 2), weights);
      allocations = items.map((item, index) => ({ purchaseItemId: item.id, amount: shares[index] }));
    }

    const created = await tx.purchaseAdditionalCost.create({
      data: {
        purchaseId,
        type: input.type,
        description: input.description ?? null,
        amount: money(input.amount),
        allocationBasis: basis,
        isInventoryCost: input.isInventoryCost ?? true,
        approved: input.approved ?? false,
        allocations: {
          create: allocations.map((allocation) => ({
            purchaseItemId: allocation.purchaseItemId,
            amount: money(allocation.amount),
            basis,
          })),
        },
      },
    });
    return created.id;
  }

  private async recalcTotals(tx: Prisma.TransactionClient, purchaseId: string) {
    const items = await tx.purchaseItem.findMany({ where: { purchaseId } });
    const costs = await tx.purchaseAdditionalCost.findMany({ where: { purchaseId } });
    const subtotal = items.reduce<Prisma.Decimal>(
      (sum, item) => sum.plus(item.lineTotal),
      new Prisma.Decimal(0),
    );
    const additionalCostTotal = costs.reduce<Prisma.Decimal>(
      (sum, entry) => sum.plus(entry.amount),
      new Prisma.Decimal(0),
    );
    const inventoryCostTotal = costs
      .filter((entry) => entry.approved && entry.isInventoryCost)
      .reduce<Prisma.Decimal>((sum, entry) => sum.plus(entry.amount), new Prisma.Decimal(0));
    await tx.purchase.update({
      where: { id: purchaseId },
      data: { subtotal, additionalCostTotal, inventoryCostTotal },
    });
  }

  async create(dto: CreatePurchaseDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const supplier = await this.prisma.supplier.findUnique({ where: { id: dto.supplierId } });
    if (!supplier) throw Errors.validation('Supplier does not exist');
    if (!supplier.isActive) throw Errors.validation('Supplier is inactive');

    const items = await this.normalizeItems(this.prisma, dto.items);
    const reference = await this.sequence.nextFormatted('PO', ymdCompact(new Date(dto.purchaseDate)));

    const purchaseId = await this.prisma.$transaction(async (tx) => {
      const purchase = await tx.purchase.create({
        data: {
          reference,
          supplierId: dto.supplierId,
          storeId,
          status: 'DRAFT',
          purchaseDate: new Date(dto.purchaseDate),
          expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : null,
          notes: dto.notes ?? null,
          createdById: auth.userId,
          subtotal: money(add(...items.map((item) => item.lineTotal))),
          items: {
            create: items.map((item) => ({
              variantId: item.variantId,
              orderedQty: item.quantity,
              unitCost: cost(item.unitCost),
              lineTotal: money(item.lineTotal),
            })),
          },
        },
      });
      if (dto.additionalCosts?.length) {
        const createdItems = await tx.purchaseItem.findMany({
          where: { purchaseId: purchase.id },
          select: { id: true, variantId: true, orderedQty: true, lineTotal: true },
        });
        for (const additional of dto.additionalCosts) {
          await this.createCostRows(
            tx,
            purchase.id,
            createdItems.map((item) => ({
              id: item.id,
              variantId: item.variantId,
              quantity: item.orderedQty,
              lineTotal: item.lineTotal,
            })),
            additional,
          );
        }
      }
      await this.recalcTotals(tx, purchase.id);
      return purchase.id;
    });

    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'Purchase',
      entityId: purchaseId,
      storeId,
      after: { reference, supplierId: dto.supplierId, items },
    });
    return this.detail(purchaseId, auth);
  }

  async update(id: string, dto: UpdatePurchaseDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const purchase = await this.prisma.purchase.findUnique({
      where: { id },
      include: { _count: { select: { receipts: true } }, items: true, additionalCosts: true },
    });
    if (!purchase) throw Errors.notFound('Purchase');
    if (purchase.storeId !== storeId) throw Errors.storeForbidden();
    if (purchase.status !== 'DRAFT') {
      throw Errors.conflict('Only draft purchases can be edited', 'PURCHASE_NOT_DRAFT');
    }
    if (purchase._count.receipts > 0) {
      throw Errors.conflict('Purchases with receipts cannot be edited', 'PURCHASE_HAS_RECEIPTS');
    }

    const items = dto.items ? await this.normalizeItems(this.prisma, dto.items) : null;
    if (dto.supplierId) {
      const supplier = await this.prisma.supplier.findUnique({ where: { id: dto.supplierId } });
      if (!supplier || !supplier.isActive) throw Errors.validation('Supplier is not available');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.purchase.update({
        where: { id },
        data: {
          ...(dto.supplierId === undefined ? {} : { supplierId: dto.supplierId }),
          ...(dto.purchaseDate === undefined ? {} : { purchaseDate: new Date(dto.purchaseDate) }),
          ...(dto.expectedDate === undefined
            ? {}
            : { expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : null }),
          ...(dto.notes === undefined ? {} : { notes: dto.notes }),
        },
      });
      if (items) {
        await tx.purchaseCostAllocation.deleteMany({
          where: { additionalCost: { purchaseId: id } },
        });
        await tx.purchaseItem.deleteMany({ where: { purchaseId: id } });
        await tx.purchaseItem.createMany({
          data: items.map((item) => ({
            purchaseId: id,
            variantId: item.variantId,
            orderedQty: item.quantity,
            unitCost: cost(item.unitCost),
            lineTotal: money(item.lineTotal),
          })),
        });
        const createdItems = await tx.purchaseItem.findMany({
          where: { purchaseId: id },
          include: { variant: { select: { id: true } } },
        });
        const costs = await tx.purchaseAdditionalCost.findMany({ where: { purchaseId: id } });
        for (const existing of costs) {
          const basis = existing.allocationBasis;
          let weights: string[];
          if (basis === 'EXTENDED_VALUE') weights = createdItems.map((item) => item.lineTotal.toString());
          else if (basis === 'QUANTITY') weights = createdItems.map((item) => String(item.orderedQty));
          else weights = createdItems.map(() => '1');
          const shares = allocate(existing.amount.toString(), weights);
          await tx.purchaseCostAllocation.createMany({
            data: createdItems.map((itemOfPurchase, index) => ({
              additionalCostId: existing.id,
              purchaseItemId: itemOfPurchase.id,
              amount: money(shares[index]),
              basis,
            })),
          });
        }
      }
      await this.recalcTotals(tx, id);
    });

    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'Purchase',
      entityId: id,
      storeId,
      after: { supplierId: dto.supplierId, items: dto.items?.length },
    });
    return this.detail(id, auth);
  }

  async confirm(id: string, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const purchase = await this.prisma.purchase.findUnique({
      where: { id },
      include: { _count: { select: { items: true } } },
    });
    if (!purchase) throw Errors.notFound('Purchase');
    if (purchase.storeId !== storeId) throw Errors.storeForbidden();
    if (purchase.status !== 'DRAFT') {
      throw Errors.conflict('Only draft purchases can be confirmed', 'INVALID_PURCHASE_STATE');
    }
    if (purchase._count.items === 0) throw Errors.validation('A purchase must contain at least one line');
    await this.prisma.purchase.update({
      where: { id },
      data: { status: 'CONFIRMED', confirmedAt: new Date() },
    });
    await this.audit.recordAuth(auth, {
      action: 'CONFIRM',
      entityType: 'Purchase',
      entityId: id,
      storeId,
      after: { status: 'CONFIRMED' },
    });
    return this.detail(id, auth);
  }

  async receive(id: string, dto: ReceivePurchaseDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const purchase = await this.prisma.purchase.findUnique({
      where: { id },
      include: {
        items: true,
        additionalCosts: { include: { allocations: true } },
      },
    });
    if (!purchase) throw Errors.notFound('Purchase');
    if (purchase.storeId !== storeId) throw Errors.storeForbidden();
    if (!['CONFIRMED', 'PARTIALLY_RECEIVED'].includes(purchase.status)) {
      throw Errors.conflict(
        'Only confirmed or partially received purchases can be received',
        'INVALID_PURCHASE_STATE',
      );
    }

    const lines = dto.items.filter((item) => item.receivedQty > 0);
    if (!lines.length) throw Errors.validation('Enter at least one received quantity');

    const receiptId = await this.prisma.$transaction(async (tx) => {
      const receipt = await tx.purchaseReceipt.create({
        data: {
          purchaseId: id,
          storeId,
          receivedAt: dto.receivedAt ? new Date(dto.receivedAt) : new Date(),
          receivedById: auth.userId,
          notes: dto.notes ?? null,
          inspectionNotes: dto.inspectionNotes ?? null,
        },
      });

      const accountingLines: Array<Record<string, string | number>> = [];
      for (const input of lines) {
        const item = purchase.items.find((entry) => entry.id === input.purchaseItemId);
        if (!item) throw Errors.validation('Purchase line does not belong to this purchase');
        const remaining = item.orderedQty - item.receivedQty;
        if (input.receivedQty > remaining) {
          throw Errors.validation(
            `Received quantity exceeds the remaining ${remaining} units for this line`,
          );
        }
        const damaged = input.damagedQty ?? 0;
        const rejected = input.rejectedQty ?? 0;
        if (damaged + rejected > input.receivedQty) {
          throw Errors.validation('Damaged and rejected quantities cannot exceed received quantity');
        }
        const goodQty = input.receivedQty - damaged - rejected;
        const approvedInventoryAllocation = purchase.additionalCosts
          .filter((entry) => entry.approved && entry.isInventoryCost)
          .flatMap((entry) => entry.allocations)
          .filter((allocation) => allocation.purchaseItemId === item.id)
          .reduce((sum, allocation) => sum.plus(allocation.amount), new Prisma.Decimal(0));
        const allocatedPerUnit = approvedInventoryAllocation.div(item.orderedQty).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
        const landedUnitCost = item.unitCost.plus(allocatedPerUnit).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);

        const ref = {
          type: 'PurchaseReceipt',
          id: receipt.id,
          note: `Purchase ${purchase.reference} receipt`,
          createdById: auth.userId,
        };
        if (goodQty > 0) {
          await this.ledger.purchaseReceipt(tx, storeId, item.variantId, goodQty, ref);
          await this.variantCost.receive(tx, {
            variantId: item.variantId,
            quantity: goodQty,
            landedUnitCost,
            referenceType: 'PurchaseReceipt',
            referenceId: receipt.id,
          });
        }
        if (damaged + rejected > 0) {
          await this.ledger.purchaseReceiptDamaged(tx, storeId, item.variantId, damaged + rejected, {
            ...ref,
            note: `${damaged + rejected} unit(s) received damaged/rejected`,
          });
        }
        await tx.purchaseReceiptItem.create({
          data: {
            receiptId: receipt.id,
            purchaseItemId: item.id,
            variantId: item.variantId,
            receivedQty: input.receivedQty,
            damagedQty: damaged,
            rejectedQty: rejected,
            unitCost: item.unitCost,
            landedUnitCost,
            note: input.note ?? null,
          },
        });
        accountingLines.push({
          purchaseItemId: item.id,
          variantId: item.variantId,
          receivedQty: input.receivedQty,
          sellableQty: goodQty,
          damagedQty: damaged,
          rejectedQty: rejected,
          unitCost: item.unitCost.toString(),
          landedUnitCost: landedUnitCost.toString(),
        });
        await tx.purchaseItem.update({
          where: { id: item.id },
          data: { receivedQty: item.receivedQty + input.receivedQty },
        });
        item.receivedQty += input.receivedQty;
      }

      const items = await tx.purchaseItem.findMany({ where: { purchaseId: id } });
      const fullyReceived = items.every((item) => item.receivedQty >= item.orderedQty);
      await tx.purchase.update({
        where: { id },
        data: { status: fullyReceived ? 'FULLY_RECEIVED' : 'PARTIALLY_RECEIVED' },
      });
      await this.accounting.recordEvent(tx, {
        eventKey: `purchase-receipt:${receipt.id}`,
        eventType: 'PURCHASE_RECEIPT_RECORDED',
        sourceType: 'PurchaseReceipt',
        sourceId: receipt.id,
        payload: {
          purchaseId: id,
          purchaseReference: purchase.reference,
          storeId,
          receivedAt: receipt.receivedAt.toISOString(),
          lines: accountingLines,
          note: 'Inventory/AP posting remains pending accountant-approved mapping.',
        } as unknown as Prisma.InputJsonValue,
      });
      return receipt.id;
    });

    await this.audit.recordAuth(auth, {
      action: 'RECEIVE',
      entityType: 'PurchaseReceipt',
      entityId: receiptId,
      storeId,
      after: { purchaseId: id, items: dto.items },
    });
    return this.detail(id, auth);
  }

  async complete(id: string, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const purchase = await this.prisma.purchase.findUnique({ where: { id } });
    if (!purchase) throw Errors.notFound('Purchase');
    if (purchase.storeId !== storeId) throw Errors.storeForbidden();
    if (purchase.status !== 'FULLY_RECEIVED') {
      throw Errors.conflict('Only fully received purchases can be completed', 'INVALID_PURCHASE_STATE');
    }
    await this.prisma.purchase.update({
      where: { id },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });
    await this.audit.recordAuth(auth, {
      action: 'CONFIRM',
      entityType: 'Purchase',
      entityId: id,
      storeId,
      after: { status: 'COMPLETED' },
    });
    return this.detail(id, auth);
  }

  async cancel(id: string, reason: string | undefined, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const purchase = await this.prisma.purchase.findUnique({
      where: { id },
      include: { _count: { select: { receipts: true } } },
    });
    if (!purchase) throw Errors.notFound('Purchase');
    if (purchase.storeId !== storeId) throw Errors.storeForbidden();
    if (!['DRAFT', 'CONFIRMED'].includes(purchase.status) || purchase._count.receipts > 0) {
      throw Errors.conflict(
        'Only unreceived draft or confirmed purchases can be cancelled',
        'PURCHASE_NOT_CANCELLABLE',
      );
    }
    await this.prisma.purchase.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });
    await this.audit.recordAuth(auth, {
      action: 'CANCEL',
      entityType: 'Purchase',
      entityId: id,
      storeId,
      reason: reason ?? null,
      after: { status: 'CANCELLED' },
    });
    return this.detail(id, auth);
  }

  async addCost(id: string, dto: AdditionalCostInputDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const purchase = await this.prisma.purchase.findUnique({
      where: { id },
      include: {
        items: true,
        _count: { select: { receipts: true } },
      },
    });
    if (!purchase) throw Errors.notFound('Purchase');
    if (purchase.storeId !== storeId) throw Errors.storeForbidden();
    if (purchase._count.receipts > 0) {
      throw new BusinessException(
        'PURCHASE_COSTS_LOCKED',
        'Additional costs cannot be changed after a receipt because they affect weighted average cost',
        409,
      );
    }
    if (!purchase.items.length) throw Errors.validation('Add purchase lines before additional costs');
    if (purchase.items.some((item) => item.receivedQty > 0)) {
      throw Errors.conflict('Costs cannot be added after receiving has started', 'PURCHASE_COSTS_LOCKED');
    }
    const costId = await this.prisma.$transaction(async (tx) => {
      const created = await this.createCostRows(
        tx,
        id,
        purchase.items.map((item) => ({
          id: item.id,
          variantId: item.variantId,
          quantity: item.orderedQty,
          lineTotal: item.lineTotal,
        })),
        dto,
      );
      await this.recalcTotals(tx, id);
      return created;
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'PurchaseAdditionalCost',
      entityId: costId,
      storeId,
      after: { purchaseId: id, ...dto },
    });
    return this.detail(id, auth);
  }

  async approveCost(id: string, costId: string, approved: boolean, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const purchase = await this.prisma.purchase.findUnique({
      where: { id },
      include: { _count: { select: { receipts: true } } },
    });
    if (!purchase) throw Errors.notFound('Purchase');
    if (purchase.storeId !== storeId) throw Errors.storeForbidden();
    if (purchase._count.receipts > 0) {
      throw Errors.conflict('Costs cannot be re-approved after receiving has started', 'PURCHASE_COSTS_LOCKED');
    }
    const cost = await this.prisma.purchaseAdditionalCost.findFirst({ where: { id: costId, purchaseId: id } });
    if (!cost) throw Errors.notFound('Additional cost');
    await this.prisma.$transaction(async (tx) => {
      await tx.purchaseAdditionalCost.update({ where: { id: costId }, data: { approved } });
      await this.recalcTotals(tx, id);
    });
    await this.audit.recordAuth(auth, {
      action: approved ? 'CONFIRM' : 'CORRECT',
      entityType: 'PurchaseAdditionalCost',
      entityId: costId,
      storeId,
      before: { approved: cost.approved },
      after: { approved },
    });
    return this.detail(id, auth);
  }

  async listReceipts(auth: AuthContext, page = 1, pageSize = 20) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.purchaseReceipt.findMany({
        where: { storeId },
        include: {
          purchase: { select: { id: true, reference: true, supplier: { select: { name: true } } } },
          items: { include: { variant: { select: { sku: true } } } },
        },
        orderBy: { receivedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.purchaseReceipt.count({ where: { storeId } }),
    ]);
    return paginate(items, total, page, pageSize);
  }

  /** Helper used by reports to expose the cost basis of a received purchase. */
  remainingQuantity(items: Array<{ orderedQty: number; receivedQty: number }>): number {
    return items.reduce((sum, item) => sum + Math.max(0, item.orderedQty - item.receivedQty), 0);
  }

  /** Total of approved inventory cost allocations for a purchase line. */
  inventoryCostPerUnit(
    unitCost: Prisma.Decimal,
    allocationTotal: Prisma.Decimal,
    orderedQty: number,
  ): Prisma.Decimal {
    if (orderedQty <= 0) return cost(unitCost);
    return cost(unitCost).plus(allocationTotal.div(orderedQty)).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
  }

  /** Exposed for unit tests. */
  computeLineTotal(unitCost: string, quantity: number): string {
    return round(multiply(unitCost, String(quantity)), 2);
  }

  computeNetSubtotal(lineTotals: string[]): string {
    return subtract(add(...lineTotals), '0');
  }
}
