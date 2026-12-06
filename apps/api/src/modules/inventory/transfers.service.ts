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
  CancelTransferDto,
  CreateTransferDto,
  DispatchTransferDto,
  ReceiveTransferDto,
  TransferQueryDto,
} from './dto/inventory.dto';
import { ymdCompact } from '../../common/utils/date';

const TRANSFER_INCLUDE = {
  fromStore: { select: { id: true, name: true, code: true } },
  toStore: { select: { id: true, name: true, code: true } },
  items: {
    include: {
      variant: {
        select: {
          id: true,
          sku: true,
          product: { select: { id: true, name: true, baseSku: true } },
        },
      },
    },
  },
} satisfies Prisma.StockTransferInclude;

/**
 * Store-to-store transfers. Stock moves out of the source on dispatch, is
 * tracked as in-transit at the source, and enters the destination only on
 * receipt. A transfer is neither a sale nor a purchase.
 */
@Injectable()
export class TransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
    private readonly storeContext: StoreContextService,
    private readonly audit: AuditService,
    private readonly sequence: SequenceService,
  ) {}

  async list(query: TransferQueryDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const direction = query.direction ?? 'all';
    const scope: Prisma.StockTransferWhereInput =
      direction === 'inbound'
        ? { toStoreId: storeId }
        : direction === 'outbound'
          ? { fromStoreId: storeId }
          : { OR: [{ fromStoreId: storeId }, { toStoreId: storeId }] };
    const where: Prisma.StockTransferWhereInput = {
      ...scope,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { reference: { contains: query.search } },
              { items: { some: { variant: { sku: { contains: query.search } } } } },
            ],
          }
        : {}),
    };
    const { skip, take } = pageArgs(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.stockTransfer.findMany({
        where,
        include: TRANSFER_INCLUDE,
        orderBy: orderBy(query.sortBy, query.sortDir, ['createdAt', 'dispatchedAt', 'reference'] as const, 'createdAt'),
        skip,
        take,
      }),
      this.prisma.stockTransfer.count({ where }),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  }

  async detail(id: string, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const transfer = await this.prisma.stockTransfer.findUnique({
      where: { id },
      include: TRANSFER_INCLUDE,
    });
    if (!transfer) throw Errors.notFound('Transfer');
    if (transfer.fromStoreId !== storeId && transfer.toStoreId !== storeId && !auth.businessWide) {
      throw Errors.storeForbidden();
    }
    return {
      ...transfer,
      canDispatch: transfer.status === 'DRAFT' && transfer.fromStoreId === storeId,
      canReceive:
        transfer.toStoreId === storeId &&
        ['DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(transfer.status),
      canCancel: transfer.status === 'DRAFT' && transfer.fromStoreId === storeId,
    };
  }

  async create(dto: CreateTransferDto, auth: AuthContext) {
    const fromStoreId = this.storeContext.requireActiveStore(auth);
    if (dto.toStoreId === fromStoreId) {
      throw Errors.validation('Source and destination stores must be different');
    }
    const toStore = await this.prisma.store.findUnique({ where: { id: dto.toStoreId } });
    if (!toStore || toStore.status !== 'ACTIVE') throw Errors.validation('Destination store is not active');

    const variantIds = dto.items.map((item) => item.variantId);
    if (new Set(variantIds).size !== variantIds.length) {
      throw Errors.validation('A variant can only appear once per transfer');
    }
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds } },
      select: { id: true, sku: true, status: true },
    });
    if (variants.length !== variantIds.length) throw Errors.validation('One or more variants do not exist');
    if (variants.some((variant) => variant.status !== 'ACTIVE')) {
      throw Errors.validation('Only active variants can be transferred');
    }

    const reference = await this.sequence.nextFormatted('TRF', ymdCompact());
    const transfer = await this.prisma.stockTransfer.create({
      data: {
        reference,
        fromStoreId,
        toStoreId: dto.toStoreId,
        notes: dto.notes ?? null,
        createdById: auth.userId,
        items: {
          create: dto.items.map((item) => ({
            variantId: item.variantId,
            dispatchedQty: item.quantity,
          })),
        },
      },
      include: TRANSFER_INCLUDE,
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'StockTransfer',
      entityId: transfer.id,
      storeId: fromStoreId,
      after: { reference, toStore: toStore.code, items: dto.items },
    });
    return transfer;
  }

  async dispatch(id: string, dto: DispatchTransferDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const transfer = await this.prisma.stockTransfer.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!transfer) throw Errors.notFound('Transfer');
    if (transfer.fromStoreId !== storeId) throw Errors.storeForbidden();
    if (transfer.status !== 'DRAFT') {
      throw Errors.conflict('Only draft transfers can be dispatched', 'INVALID_TRANSFER_STATE');
    }

    await this.prisma.$transaction(async (tx) => {
      const ref = { type: 'StockTransfer', id: transfer.id, note: dto.notes, createdById: auth.userId };
      for (const item of transfer.items) {
        await this.ledger.transferOut(tx, storeId, item.variantId, item.dispatchedQty, ref);
      }
      await tx.stockTransfer.update({
        where: { id },
        data: {
          status: 'DISPATCHED',
          dispatchedAt: new Date(),
          dispatchedById: auth.userId,
          ...(dto.notes === undefined ? {} : { notes: dto.notes }),
        },
      });
    });

    await this.audit.recordAuth(auth, {
      action: 'DISPATCH',
      entityType: 'StockTransfer',
      entityId: id,
      storeId,
      after: { status: 'DISPATCHED' },
    });
    return this.detail(id, auth);
  }

  async receive(id: string, dto: ReceiveTransferDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const transfer = await this.prisma.stockTransfer.findUnique({
      where: { id },
      include: { items: { include: { variant: { select: { sku: true } } } } },
    });
    if (!transfer) throw Errors.notFound('Transfer');
    if (transfer.toStoreId !== storeId) throw Errors.storeForbidden();
    if (!['DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(transfer.status)) {
      throw Errors.conflict('This transfer cannot be received in its current state', 'INVALID_TRANSFER_STATE');
    }

    const hasDiscrepancy = dto.items.some((item) => {
      const transferItem = transfer.items.find((entry) => entry.id === item.transferItemId);
      return transferItem ? item.receivedQty < transferItem.dispatchedQty : false;
    });
    if (hasDiscrepancy && !auth.permissions.includes('*') && !auth.permissions.includes('inventory.transfer.discrepancy')) {
      throw Errors.forbidden('Recording a short receipt requires discrepancy approval permission');
    }

    await this.prisma.$transaction(async (tx) => {
      for (const input of dto.items) {
        const item = transfer.items.find((entry) => entry.id === input.transferItemId);
        if (!item) throw Errors.validation('Transfer item does not belong to this transfer');
        const remaining = item.dispatchedQty - item.receivedQty;
        if (input.receivedQty < 0 || input.receivedQty > remaining) {
          throw Errors.validation(
            `Received quantity for ${item.variant.sku} must be between 0 and ${remaining}`,
          );
        }
        if (input.receivedQty === 0) continue;

        const ref = {
          type: 'StockTransfer',
          id: transfer.id,
          note: dto.notes ?? `Transfer ${transfer.reference} receipt`,
          createdById: auth.userId,
        };
        await this.ledger.transferIn(tx, storeId, item.variantId, input.receivedQty, ref);
        await this.ledger.transferInTransitCleared(tx, transfer.fromStoreId, item.variantId, input.receivedQty, ref);
        await tx.stockTransferItem.update({
          where: { id: item.id },
          data: {
            receivedQty: item.receivedQty + input.receivedQty,
            discrepancyQty: item.dispatchedQty - (item.receivedQty + input.receivedQty),
            ...(input.discrepancyReason ? { discrepancyReason: input.discrepancyReason } : {}),
          },
        });
        item.receivedQty += input.receivedQty;
      }

      const updatedItems = await tx.stockTransferItem.findMany({ where: { transferId: id } });
      const fullyReceived = updatedItems.every((item) => item.receivedQty >= item.dispatchedQty);
      const anyReceived = updatedItems.some((item) => item.receivedQty > 0);
      await tx.stockTransfer.update({
        where: { id },
        data: {
          status: fullyReceived ? 'RECEIVED' : anyReceived ? 'PARTIALLY_RECEIVED' : transfer.status,
          ...(fullyReceived ? { receivedAt: new Date(), receivedById: auth.userId } : {}),
          ...(dto.notes === undefined ? {} : { notes: dto.notes }),
          ...(hasDiscrepancy
            ? {
                discrepancyApprovedById: auth.userId,
                discrepancyNotes: dto.discrepancyNotes ?? 'Short receipt approved during receiving',
              }
            : {}),
        },
      });
    });

    await this.audit.recordAuth(auth, {
      action: 'RECEIVE',
      entityType: 'StockTransfer',
      entityId: id,
      storeId,
      after: { items: dto.items, discrepancy: hasDiscrepancy },
    });
    return this.detail(id, auth);
  }

  async cancel(id: string, dto: CancelTransferDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const transfer = await this.prisma.stockTransfer.findUnique({ where: { id } });
    if (!transfer) throw Errors.notFound('Transfer');
    if (transfer.fromStoreId !== storeId) throw Errors.storeForbidden();
    if (transfer.status !== 'DRAFT') {
      throw Errors.conflict('Only draft transfers can be cancelled', 'INVALID_TRANSFER_STATE');
    }
    await this.prisma.stockTransfer.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        ...(dto.reason ? { notes: `${transfer.notes ?? ''}\nCancelled: ${dto.reason}`.trim() } : {}),
      },
    });
    await this.audit.recordAuth(auth, {
      action: 'CANCEL',
      entityType: 'StockTransfer',
      entityId: id,
      storeId,
      reason: dto.reason ?? null,
      after: { status: 'CANCELLED' },
    });
    return this.detail(id, auth);
  }
}
