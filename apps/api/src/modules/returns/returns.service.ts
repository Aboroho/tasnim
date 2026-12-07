import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccountingService } from '../accounting/accounting.service';
import { Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import { SequenceService } from '../../common/services/sequence.service';
import { StoreContextService } from '../../common/services/store-context.service';
import { InventoryLedgerService } from '../inventory/inventory-ledger.service';
import { VariantCostService } from '../inventory/variant-cost.service';
import { orderBy, pageArgs, paginate } from '../../common/dto/pagination.dto';
import { ymdCompact } from '../../common/utils/date';
import type { AuthContext } from '../../common/auth/auth.types';
import type {
  CreateReturnDto,
  InspectReturnDto,
  ReceiveReturnDto,
  ReturnQueryDto,
} from './dto/return.dto';

const RETURN_INCLUDE = {
  order: {
    select: {
      id: true,
      orderNumber: true,
      orderDate: true,
      status: true,
      customerName: true,
      customerPhone: true,
      totalAmount: true,
      storeId: true,
    },
  },
  store: { select: { id: true, name: true, code: true } },
  customer: { select: { id: true, name: true, phone: true } },
  items: {
    include: {
      orderItem: {
        select: {
          id: true,
          productName: true,
          variantSku: true,
          unitPrice: true,
          unitCostSnapshot: true,
          quantity: true,
        },
      },
      variant: { select: { id: true, sku: true, product: { select: { name: true } } } },
    },
  },
  inspections: { orderBy: { inspectedAt: 'desc' as const } },
  exchanges: { select: { id: true, reference: true, status: true } },
} satisfies Prisma.ReturnInclude;

@Injectable()
export class ReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
    private readonly variantCost: VariantCostService,
    private readonly storeContext: StoreContextService,
    private readonly audit: AuditService,
    private readonly sequence: SequenceService,
    private readonly accounting: AccountingService,
  ) {}

  async list(query: ReturnQueryDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const where: Prisma.ReturnWhereInput = {
      storeId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.orderId ? { orderId: query.orderId } : {}),
    };
    if (query.search) {
      where.OR = [
        { reference: { contains: query.search } },
        { order: { orderNumber: { contains: query.search } } },
        { customer: { name: { contains: query.search } } },
      ];
    }
    const { skip, take } = pageArgs(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.return.findMany({
        where,
        include: {
          order: { select: { id: true, orderNumber: true, customerName: true } },
          items: { select: { expectedQty: true, receivedQty: true, acceptedQty: true, rejectedQty: true } },
        },
        orderBy: orderBy(query.sortBy, query.sortDir, ['createdAt', 'reference', 'status'] as const, 'createdAt'),
        skip,
        take,
      }),
      this.prisma.return.count({ where }),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  }

  async detail(id: string, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const record = await this.prisma.return.findUnique({ where: { id }, include: RETURN_INCLUDE });
    if (!record) throw Errors.notFound('Return');
    if (record.storeId !== storeId && !auth.businessWide) throw Errors.storeForbidden();
    return record;
  }

  async create(dto: CreateReturnDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const order = await this.prisma.order.findUnique({
      where: { id: dto.orderId },
      include: { items: true },
    });
    if (!order) throw Errors.notFound('Order');
    if (order.storeId !== storeId) throw Errors.storeForbidden();
    if (!['DISPATCHED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'RETURNED'].includes(order.status)) {
      throw Errors.validation('Returns can only be recorded for dispatched or delivered orders');
    }
    const source =
      dto.source ??
      (dto.reason === 'COURIER_RETURN' || dto.reason === 'CUSTOMER_REFUSED' ? 'COURIER' : 'CUSTOMER');

    const seen = new Set<string>();
    for (const input of dto.items) {
      if (seen.has(input.orderItemId)) throw Errors.validation('Each order item can appear once per return');
      seen.add(input.orderItemId);
      const item = order.items.find((entry) => entry.id === input.orderItemId);
      if (!item) throw Errors.validation('Return item does not belong to the selected order');
      const returnable = item.quantity - item.returnedQty;
      if (input.expectedQty > returnable) {
        throw Errors.validation(
          `Return quantity for ${item.variantSku} exceeds the returnable quantity (${returnable})`,
        );
      }
    }

    const reference = await this.sequence.nextFormatted('RET', ymdCompact());
    const created = await this.prisma.return.create({
      data: {
        reference,
        orderId: order.id,
        storeId,
        customerId: order.customerId,
        status: 'REQUESTED',
        source,
        reason: dto.reason,
        notes: dto.notes ?? null,
        requestedById: auth.userId,
        items: {
          create: dto.items.map((input) => {
            const item = order.items.find((entry) => entry.id === input.orderItemId)!;
            return {
              orderItemId: input.orderItemId,
              variantId: item.variantId!,
              expectedQty: input.expectedQty,
            };
          }),
        },
      },
    });

    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'Return',
      entityId: created.id,
      storeId,
      after: { reference, orderId: order.id, items: dto.items, source },
    });
    return this.detail(created.id, auth);
  }

  async markExpected(id: string, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const record = await this.prisma.return.findUnique({ where: { id } });
    if (!record) throw Errors.notFound('Return');
    if (record.storeId !== storeId) throw Errors.storeForbidden();
    if (record.status !== 'REQUESTED') {
      throw Errors.conflict('Only requested returns can be marked as expected', 'INVALID_RETURN_STATE');
    }
    await this.prisma.return.update({
      where: { id },
      data: { status: 'EXPECTED', expectedAt: new Date() },
    });
    await this.audit.recordAuth(auth, {
      action: 'STATUS_CHANGE',
      entityType: 'Return',
      entityId: id,
      storeId,
      before: { status: 'REQUESTED' },
      after: { status: 'EXPECTED' },
    });
    return this.detail(id, auth);
  }

  /** Physical receipt only. Courier status is never treated as receipt. */
  async receive(id: string, dto: ReceiveReturnDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const record = await this.prisma.return.findUnique({
      where: { id },
      include: { items: { include: { orderItem: true } } },
    });
    if (!record) throw Errors.notFound('Return');
    if (record.storeId !== storeId) throw Errors.storeForbidden();
    if (!['REQUESTED', 'EXPECTED'].includes(record.status)) {
      throw Errors.conflict('This return cannot be received in its current state', 'INVALID_RETURN_STATE');
    }

    const receiptAt = dto.receivedAt ? new Date(dto.receivedAt) : new Date();
    const accountingItems: Array<{
      returnItemId: string; orderItemId: string; variantId: string; quantity: number; receivedQty: number; unitCostSnapshot: string | null;
    }> = [];
    await this.prisma.$transaction(async (tx) => {
      for (const input of dto.items) {
        const item = record.items.find((entry) => entry.id === input.returnItemId);
        if (!item) throw Errors.validation('Return item does not belong to this return');
        const remaining = item.expectedQty - item.receivedQty;
        if (input.receivedQty < 0 || input.receivedQty > remaining) {
          throw Errors.validation(`Received quantity must be between 0 and ${remaining}`);
        }
        if (input.receivedQty === 0) continue;
        const ref = {
          type: 'Return',
          id: id,
          note: `Return ${record.reference} physically received`,
          createdById: auth.userId,
        };
        if (record.source === 'COURIER') {
          // Undelivered courier returns remained in business-owned WAC throughout custody.
          await this.ledger.returnReceived(tx, storeId, item.variantId, input.receivedQty, ref);
        } else {
          await this.ledger.customerReturnReceived(tx, storeId, item.variantId, input.receivedQty, ref);
          // A delivered customer return re-enters owned WAC at physical receipt,
          // even while quarantined or later classified as damaged.
          await this.variantCost.returnReceived(tx, {
            variantId: item.variantId,
            quantity: input.receivedQty,
            originalUnitCost: item.orderItem.unitCostSnapshot,
            referenceType: 'Return',
            referenceId: id,
          });
        }
        await tx.returnItem.update({
          where: { id: item.id },
          data: { receivedQty: item.receivedQty + input.receivedQty },
        });
        if (record.source === 'CUSTOMER') {
          const orderItem = await tx.orderItem.findUnique({ where: { id: item.orderItemId } });
          if (orderItem) {
            await tx.orderItem.update({
              where: { id: orderItem.id },
              data: {
                returnedQty: orderItem.returnedQty + input.receivedQty,
                deliveryOutcome: 'RETURNED',
              },
            });
          }
        }
        item.receivedQty += input.receivedQty;
        accountingItems.push({
          returnItemId: item.id,
          orderItemId: item.orderItemId,
          variantId: item.variantId,
          quantity: input.receivedQty,
          receivedQty: item.receivedQty,
          unitCostSnapshot: item.orderItem.unitCostSnapshot?.toString() ?? null,
        });
      }
      if (accountingItems.length > 0) {
        const stableLines = [...accountingItems].sort((a, b) => a.returnItemId.localeCompare(b.returnItemId));
        const keyDigest = createHash('sha256').update(JSON.stringify(stableLines)).digest('hex');
        await this.accounting.recordEvent(tx, {
          eventKey: `return-receipt:${id}:${keyDigest}`,
          eventType: 'RETURN_PHYSICALLY_RECEIVED',
          sourceType: 'Return',
          sourceId: id,
          payload: {
            returnId: id,
            returnReference: record.reference,
            orderId: record.orderId,
            storeId,
            source: record.source,
            receivedAt: receiptAt.toISOString(),
            lines: stableLines,
            note: 'Financial treatment remains pending accountant-approved mapping.',
          } as unknown as Prisma.InputJsonValue,
        });
      }
      const items = await tx.returnItem.findMany({ where: { returnId: id } });
      const anyReceived = items.some((item) => item.receivedQty > 0);
      await tx.return.update({
        where: { id },
        data: {
          status: anyReceived ? 'RECEIVED' : record.status,
          receivedAt: anyReceived ? receiptAt : record.receivedAt,
          receivedById: auth.userId,
          ...(dto.notes === undefined ? {} : { notes: dto.notes }),
        },
      });
    });

    await this.audit.recordAuth(auth, {
      action: 'RECEIVE',
      entityType: 'Return',
      entityId: id,
      storeId,
      after: { items: dto.items },
    });
    return this.detail(id, auth);
  }

  /** Inspection decides what becomes sellable. */
  async inspect(id: string, dto: InspectReturnDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const record = await this.prisma.return.findUnique({
      where: { id },
      include: { items: { include: { orderItem: true } } },
    });
    if (!record) throw Errors.notFound('Return');
    if (record.storeId !== storeId) throw Errors.storeForbidden();
    if (record.status !== 'RECEIVED') {
      throw Errors.conflict('Only physically received returns can be inspected', 'INVALID_RETURN_STATE');
    }

    let acceptedTotal = 0;
    let rejectedTotal = 0;
    const inspectionLines: Array<{ itemId: string; accepted: number; rejected: number; damaged: number }> = [];

    await this.prisma.$transaction(async (tx) => {
      for (const input of dto.items) {
        const item = record.items.find((entry) => entry.id === input.returnItemId);
        if (!item) throw Errors.validation('Return item does not belong to this return');
        const accepted = input.acceptedQty;
        const rejected = input.rejectedQty ?? 0;
        const damaged = input.damagedQty ?? 0;
        if (accepted + rejected + damaged > item.receivedQty) {
          throw Errors.validation(`Inspection quantities for ${item.variantId} exceed received quantity`);
        }
        if (accepted + rejected + damaged === 0) continue;
        const ref = {
          type: 'ReturnInspection',
          id: id,
          note: `Inspection of return ${record.reference}`,
          createdById: auth.userId,
        };
        if (accepted > 0) {
          await this.ledger.returnAccepted(tx, storeId, item.variantId, accepted, ref);
        }
        if (rejected + damaged > 0) {
          await this.ledger.returnRejected(tx, storeId, item.variantId, rejected + damaged, ref);
        }
        await tx.returnItem.update({
          where: { id: item.id },
          data: {
            acceptedQty: item.acceptedQty + accepted,
            rejectedQty: item.rejectedQty + rejected,
            damagedQty: item.damagedQty + damaged,
            condition: accepted > 0 ? 'SELLABLE' : damaged > 0 ? 'DAMAGED' : 'UNSELLABLE',
            restock: accepted > 0,
            note: input.note ?? item.note,
          },
        });
        acceptedTotal += accepted;
        rejectedTotal += rejected + damaged;
        inspectionLines.push({ itemId: item.id, accepted, rejected, damaged });
      }

      await tx.returnInspection.create({
        data: {
          returnId: id,
          inspectedById: auth.userId,
          acceptedQty: acceptedTotal,
          rejectedQty: rejectedTotal,
          damagedQty: dto.items.reduce((sum, item) => sum + (item.damagedQty ?? 0), 0),
          restocked: acceptedTotal > 0,
          notes: dto.notes ?? null,
          metadata: inspectionLines as unknown as Prisma.InputJsonValue,
        },
      });

      const items = await tx.returnItem.findMany({ where: { returnId: id } });
      const fullyInspected = items.every(
        (item) => item.acceptedQty + item.rejectedQty + item.damagedQty >= item.receivedQty,
      );
      await tx.return.update({
        where: { id },
        data: {
          status: fullyInspected ? (acceptedTotal > 0 ? 'ACCEPTED' : 'REJECTED') : 'INSPECTED',
          inspectedAt: new Date(),
          inspectedById: auth.userId,
          ...(fullyInspected ? { closedAt: new Date() } : {}),
          ...(dto.notes === undefined ? {} : { notes: dto.notes }),
        },
      });
    });

    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'ReturnInspection',
      entityId: id,
      storeId,
      after: { inspected: dto.items },
    });
    return this.detail(id, auth);
  }

  async cancel(id: string, reason: string | undefined, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const record = await this.prisma.return.findUnique({ where: { id } });
    if (!record) throw Errors.notFound('Return');
    if (record.storeId !== storeId) throw Errors.storeForbidden();
    if (!['REQUESTED', 'EXPECTED'].includes(record.status)) {
      throw Errors.conflict('Returns with physical receipt cannot be cancelled', 'INVALID_RETURN_STATE');
    }
    await this.prisma.return.update({
      where: { id },
      data: { status: 'CANCELLED', ...(reason ? { notes: `${record.notes ?? ''}\nCancelled: ${reason}`.trim() } : {}) },
    });
    await this.audit.recordAuth(auth, {
      action: 'CANCEL',
      entityType: 'Return',
      entityId: id,
      storeId,
      reason: reason ?? null,
    });
    return this.detail(id, auth);
  }
}
