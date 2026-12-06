import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import { SequenceService } from '../../common/services/sequence.service';
import { StoreContextService } from '../../common/services/store-context.service';
import { OrdersService } from '../orders/orders.service';
import { orderBy, pageArgs, paginate } from '../../common/dto/pagination.dto';
import { add, compare, multiply, round, subtract } from '../../common/money/decimal-string';
import { money } from '../../common/money/money';
import { ymdCompact } from '../../common/utils/date';
import type { AuthContext } from '../../common/auth/auth.types';
import type { CreateExchangeDto, ExchangeQueryDto } from './dto/exchange.dto';

const EXCHANGE_INCLUDE = {
  return: { select: { id: true, reference: true, status: true } },
  originalOrder: { select: { id: true, orderNumber: true, customerName: true, totalAmount: true } },
  store: { select: { id: true, name: true, code: true } },
  items: {
    include: {
      variant: { select: { id: true, sku: true, product: { select: { name: true } } } },
      returnItem: { select: { id: true, acceptedQty: true } },
    },
  },
} satisfies Prisma.ExchangeInclude;

@Injectable()
export class ExchangesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly storeContext: StoreContextService,
    private readonly audit: AuditService,
    private readonly sequence: SequenceService,
  ) {}

  async list(query: ExchangeQueryDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const where: Prisma.ExchangeWhereInput = {
      storeId,
      ...(query.status ? { status: query.status as Prisma.ExchangeWhereInput['status'] } : {}),
    };
    if (query.search) {
      where.OR = [
        { reference: { contains: query.search } },
        { originalOrder: { orderNumber: { contains: query.search } } },
      ];
    }
    const { skip, take } = pageArgs(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.exchange.findMany({
        where,
        include: {
          originalOrder: { select: { id: true, orderNumber: true, customerName: true } },
          return: { select: { id: true, reference: true } },
          items: true,
        },
        orderBy: orderBy(query.sortBy, query.sortDir, ['createdAt', 'reference', 'status'] as const, 'createdAt'),
        skip,
        take,
      }),
      this.prisma.exchange.count({ where }),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  }

  async detail(id: string, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const exchange = await this.prisma.exchange.findUnique({ where: { id }, include: EXCHANGE_INCLUDE });
    if (!exchange) throw Errors.notFound('Exchange');
    if (exchange.storeId !== storeId && !auth.businessWide) throw Errors.storeForbidden();
    return exchange;
  }

  async create(dto: CreateExchangeDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const returnRecord = await this.prisma.return.findUnique({
      where: { id: dto.returnId },
      include: {
        items: { include: { orderItem: true, variant: { select: { id: true, sku: true } } } },
        order: true,
        exchanges: true,
      },
    });
    if (!returnRecord) throw Errors.notFound('Return');
    if (returnRecord.storeId !== storeId) throw Errors.storeForbidden();
    if (!['ACCEPTED', 'INSPECTED', 'CLOSED'].includes(returnRecord.status)) {
      throw Errors.validation('Exchange requires inspected and accepted returned goods');
    }
    if (returnRecord.exchanges.some((exchange) => !['CANCELLED', 'COMPLETED'].includes(exchange.status))) {
      throw Errors.conflict('This return already has an active exchange', 'EXCHANGE_EXISTS');
    }
    const returnable = returnRecord.items.filter((item) => item.acceptedQty > 0);
    if (!returnable.length) throw Errors.validation('No accepted return items are available to exchange');

    const returnedValue = returnable.reduce<Prisma.Decimal>(
      (sum, item) => sum.plus(item.orderItem.unitPrice.mul(item.acceptedQty)),
      new Prisma.Decimal(0),
    );

    const order = returnRecord.order;
    const replacementItems = dto.replacements.map((item) => ({
      variantId: item.variantId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    }));

    // A separate replacement order is created; the original order is never edited.
    const replacementOrder = await this.orders.create(
      {
        customerId: order.customerId,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        customerAddress: order.customerAddress,
        channelId: order.channelId,
        items: replacementItems,
        shippingCharge: '0',
        packagingCharge: '0',
        notes: `Exchange replacement for order ${order.orderNumber}`,
        paymentMethod: order.paymentMethod,
        idempotencyKey: `exchange-${dto.returnId}-${Date.now()}`,
      },
      auth,
    );

    const replacementTotal = replacementOrder.items.reduce(
      (sum, item) => sum.plus(item.lineTotal),
      new Prisma.Decimal(0),
    );
    const priceDifference = round(subtract(replacementTotal.toString(), returnedValue.toString()), 2);

    const reference = await this.sequence.nextFormatted('EXC', ymdCompact());
    const exchange = await this.prisma.exchange.create({
      data: {
        reference,
        returnId: returnRecord.id,
        originalOrderId: order.id,
        replacementOrderId: replacementOrder.id,
        storeId,
        status: 'REPLACEMENT_RESERVED',
        priceDifference: money(priceDifference),
        notes: dto.notes ?? null,
        createdById: auth.userId,
        items: {
          create: [
            ...returnable.map((item) => ({
              returnItemId: item.id,
              orderItemId: item.orderItemId,
              variantId: item.variantId,
              direction: 'IN' as const,
              quantity: item.acceptedQty,
              unitPrice: item.orderItem.unitPrice,
              note: 'Accepted return going back into exchange',
            })),
            ...dto.replacements.map((replacement) => {
              const orderItem = replacementOrder.items.find((item) => item.variantId === replacement.variantId);
              return {
                orderItemId: orderItem?.id ?? null,
                variantId: replacement.variantId,
                direction: 'OUT' as const,
                quantity: replacement.quantity,
                unitPrice: orderItem?.unitPrice ?? money(replacement.unitPrice ?? '0'),
                note: 'Replacement item dispatched via replacement order',
              };
            }),
          ],
        },
      },
    });

    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'Exchange',
      entityId: exchange.id,
      storeId,
      after: {
        reference,
        returnId: returnRecord.id,
        replacementOrderId: replacementOrder.id,
        priceDifference,
        replacements: dto.replacements,
      },
    });
    return this.detail(exchange.id, auth);
  }

  async syncStatus(id: string, auth: AuthContext) {
    const exchange = await this.detail(id, auth);
    if (!exchange.replacementOrderId) return exchange;
    const replacement = await this.prisma.order.findUnique({ where: { id: exchange.replacementOrderId } });
    if (!replacement) throw Errors.notFound('Replacement order');
    const mapping: Record<string, 'REPLACEMENT_RESERVED' | 'REPLACEMENT_DISPATCHED' | 'COMPLETED' | 'CANCELLED'> = {
      PENDING: 'REPLACEMENT_RESERVED',
      CONFIRMED: 'REPLACEMENT_RESERVED',
      ON_HOLD: 'REPLACEMENT_RESERVED',
      DISPATCHED: 'REPLACEMENT_DISPATCHED',
      PARTIALLY_DELIVERED: 'REPLACEMENT_DISPATCHED',
      DELIVERED: 'COMPLETED',
      RETURNED: 'REPLACEMENT_DISPATCHED',
      CANCELLED: 'CANCELLED',
    };
    const nextStatus = mapping[replacement.status] ?? exchange.status;
    if (nextStatus !== exchange.status) {
      await this.prisma.exchange.update({
        where: { id },
        data: {
          status: nextStatus,
          ...(nextStatus === 'COMPLETED' ? { completedAt: new Date() } : {}),
        },
      });
      await this.audit.recordAuth(auth, {
        action: 'STATUS_CHANGE',
        entityType: 'Exchange',
        entityId: id,
        storeId: exchange.storeId,
        before: { status: exchange.status },
        after: { status: nextStatus, replacementStatus: replacement.status },
      });
    }
    return this.detail(id, auth);
  }

  async cancel(id: string, reason: string | undefined, auth: AuthContext) {
    const exchange = await this.detail(id, auth);
    if (['COMPLETED', 'CANCELLED'].includes(exchange.status)) {
      throw Errors.conflict('Completed or cancelled exchanges cannot be cancelled', 'INVALID_EXCHANGE_STATE');
    }
    if (exchange.replacementOrderId) {
      const replacement = await this.prisma.order.findUnique({ where: { id: exchange.replacementOrderId } });
      if (replacement && !['CANCELLED', 'PENDING', 'CONFIRMED', 'ON_HOLD'].includes(replacement.status)) {
        throw Errors.conflict(
          'The replacement order has already been dispatched and cannot be cancelled',
          'REPLACEMENT_DISPATCHED',
        );
      }
      if (replacement && ['PENDING', 'CONFIRMED', 'ON_HOLD'].includes(replacement.status)) {
        await this.orders.cancel(replacement.id, reason ?? 'Exchange cancelled', auth);
      }
    }
    await this.prisma.exchange.update({
      where: { id },
      data: { status: 'CANCELLED', ...(reason ? { notes: `${exchange.notes ?? ''}\nCancelled: ${reason}`.trim() } : {}) },
    });
    await this.audit.recordAuth(auth, {
      action: 'CANCEL',
      entityType: 'Exchange',
      entityId: id,
      storeId: exchange.storeId,
      reason: reason ?? null,
    });
    return this.detail(id, auth);
  }

  /** Exposed for tests: price difference between replacement and returned credit. */
  computePriceDifference(replacementTotal: string, returnedValue: string): string {
    return round(subtract(replacementTotal, returnedValue), 2);
  }

  computeReturnedValue(lines: Array<{ unitPrice: string; quantity: number }>): string {
    return round(add(...lines.map((line) => multiply(line.unitPrice, String(line.quantity)))), 2);
  }

  /** Guard against a nonsensical negative replacement quantity. */
  assertPositiveDifference(difference: string): boolean {
    return compare(difference, '0') >= 0;
  }
}
