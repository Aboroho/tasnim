import { Injectable, Logger } from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { canTransitionOrder, normalizePhone } from '@tasnim/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BusinessException, Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import { SequenceService } from '../../common/services/sequence.service';
import { StoreContextService } from '../../common/services/store-context.service';
import { InventoryLedgerService } from '../inventory/inventory-ledger.service';
import { VariantCostService } from '../inventory/variant-cost.service';
import { orderBy, pageArgs, paginate } from '../../common/dto/pagination.dto';
import { computeOrderTotals } from '../../common/money/order-totals';
import { AccountingService } from '../accounting/accounting.service';
import { add, compare, subtract } from '../../common/money/decimal-string';
import { money } from '../../common/money/money';
import { ymdCompact } from '../../common/utils/date';
import type { AuthContext } from '../../common/auth/auth.types';
import type {
  ChangeOrderStatusDto,
  CreateOrderDto,
  OrderItemInputDto,
  OrderQueryDto,
  RecordDeliveryDto,
  UpdateOrderDto,
} from './dto/order.dto';

interface ResolvedVariant {
  id: string;
  sku: string;
  status: string;
  price: Prisma.Decimal | null;
  product: {
    id: string;
    name: string;
    baseSku: string;
    status: string;
    sellingPrice: Prisma.Decimal;
    discountPrice: Prisma.Decimal | null;
  };
  attributeValues: Array<{ attributeValue: { value: string; attribute: { name: string } } }>;
}

interface PreparedLine {
  variant: ResolvedVariant;
  quantity: number;
  unitPrice: string;
  lineDiscount: string;
  lineTotal: string;
  attributes: Array<{ name: string; value: string }>;
  averageCost: string | null;
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
    private readonly variantCost: VariantCostService,
    private readonly storeContext: StoreContextService,
    private readonly audit: AuditService,
    private readonly sequence: SequenceService,
    private readonly accounting: AccountingService,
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

  private async loadOrder(id: string, auth: AuthContext) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            outcomes: { orderBy: { recordedAt: 'desc' } },
            returnItems: { include: { return: { select: { id: true, reference: true, status: true } } } },
          },
        },
        customer: { select: { id: true, name: true, phone: true } },
        channel: { select: { id: true, code: true, name: true } },
        store: { select: { id: true, code: true, name: true } },
        statusHistory: { orderBy: { createdAt: 'asc' } },
        deliveryEvents: { orderBy: { occurredAt: 'desc' } },
        notesList: { orderBy: { createdAt: 'desc' } },
        bookings: {
          orderBy: { createdAt: 'desc' },
          include: { provider: { select: { code: true, name: true } }, trackingEvents: { orderBy: { occurredAt: 'desc' }, take: 10 } },
        },
        returns: {
          include: { items: true },
          orderBy: { createdAt: 'desc' },
        },
        exchanges: { orderBy: { createdAt: 'desc' } },
        settlementAllocations: { orderBy: { confirmedAt: 'desc' } },
        _count: { select: { items: true } },
      },
    });
    if (!order) throw Errors.notFound('Order');
    if (order.storeId !== auth.activeStoreId && !auth.businessWide) throw Errors.storeForbidden();
    return order;
  }

  async detail(id: string, auth: AuthContext) {
    return this.loadOrder(id, auth);
  }

  async list(query: OrderQueryDto, auth: AuthContext) {
    const storeId = this.resolveStore(auth, query.storeId);
    const where: Prisma.OrderWhereInput = { storeId };
    if (query.search) {
      where.OR = [
        { orderNumber: { contains: query.search } },
        { customerName: { contains: query.search } },
        { customerPhone: { contains: query.search } },
        { items: { some: { variantSku: { contains: query.search } } } },
      ];
    }
    if (query.status) where.status = query.status;
    if (query.channelId) where.channelId = query.channelId;
    if (query.customerId) where.customerId = query.customerId;
    if (query.from || query.to) {
      where.orderDate = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
      };
    }
    if (query.courierStatus) {
      where.OR = [
        ...(where.OR ?? []),
        { courierStatus: { contains: query.courierStatus } },
        { bookings: { some: { courierStatus: { contains: query.courierStatus } } } },
      ];
    }
    if (query.settlementStatus) where.courierSettlementStatus = query.settlementStatus;
    if (query.unsettledOnly === 'true') where.courierSettlementStatus = 'UNSETTLED';

    const { skip, take } = pageArgs(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: {
          channel: { select: { id: true, name: true, code: true } },
          _count: { select: { items: true } },
          bookings: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: {
              id: true,
              status: true,
              consignmentId: true,
              trackingCode: true,
              courierStatus: true,
              lastSyncedAt: true,
            },
          },
        },
        orderBy: orderBy(query.sortBy, query.sortDir, ['orderDate', 'createdAt', 'orderNumber', 'totalAmount'] as const, 'orderDate'),
        skip,
        take,
      }),
      this.prisma.order.count({ where }),
    ]);

    return paginate(
      items.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        orderDate: order.orderDate,
        status: order.status,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        channel: order.channel,
        itemCount: order._count.items,
        totalAmount: order.totalAmount,
        codAmount: order.codAmount,
        courierStatus: order.courierStatus,
        latestBooking: order.bookings[0] ?? null,
        courierPaymentId: order.courierPaymentId,
        courierNetPayable: order.courierNetPayable,
        courierSettlementStatus: order.courierSettlementStatus,
        courierSettlementDate: order.courierSettlementDate,
        createdAt: order.createdAt,
      })),
      total,
      query.page,
      query.pageSize,
    );
  }

  private mergeItems(items: OrderItemInputDto[]): Array<OrderItemInputDto & { quantity: number }> {
    const merged = new Map<string, OrderItemInputDto & { quantity: number }>();
    for (const item of items) {
      const current = merged.get(item.variantId);
      if (current) {
        if (item.unitPrice && current.unitPrice && compare(item.unitPrice, current.unitPrice) !== 0) {
          throw Errors.validation('The same variant cannot be added with two different prices');
        }
        current.quantity += item.quantity;
      } else {
        merged.set(item.variantId, { ...item });
      }
    }
    return Array.from(merged.values());
  }

  private async prepareLines(
    items: Array<OrderItemInputDto & { quantity: number }>,
    charges: { orderDiscount?: string | null; shippingCharge?: string | null; packagingCharge?: string | null } = {},
  ): Promise<{ lines: PreparedLine[]; totals: ReturnType<typeof computeOrderTotals> }> {
    const variantIds = items.map((item) => item.variantId);
    const variants = (await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds } },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            baseSku: true,
            status: true,
            sellingPrice: true,
            discountPrice: true,
          },
        },
        cost: { select: { averageCost: true } },
        attributeValues: { include: { attributeValue: { include: { attribute: true } } } },
      },
    })) as unknown as Array<
      ResolvedVariant & { cost: { averageCost: Prisma.Decimal } | null }
    >;
    if (variants.length !== variantIds.length) {
      throw Errors.validation('One or more selected variants do not exist');
    }
    const resolved: PreparedLine[] = items.map((item, index) => {
      const variant = variants.find((entry) => entry.id === item.variantId)!;
      if (variant.product.status !== 'ACTIVE') {
        throw Errors.validation(`Product "${variant.product.name}" is not available for sale`);
      }
      if (variant.status !== 'ACTIVE') {
        throw Errors.validation(`Variant ${variant.sku} is not active`);
      }
      const basePrice =
        variant.price ?? variant.product.discountPrice ?? variant.product.sellingPrice;
      const unitPrice = item.unitPrice ?? basePrice.toString();
      if (compare(unitPrice, '0') < 0) throw Errors.validation('Unit price cannot be negative');
      return {
        variant,
        quantity: item.quantity,
        unitPrice,
        lineDiscount: item.lineDiscount ?? '0',
        lineTotal: '0',
        attributes: variant.attributeValues.map((link) => ({
          name: link.attributeValue.attribute.name,
          value: link.attributeValue.value,
        })),
        averageCost: variant.cost?.averageCost?.toString() ?? null,
      };
    });
    // Ordering of compute lines must match input ordering.
    const totals = computeOrderTotals({
      items: resolved.map((line) => ({
        unitPrice: line.unitPrice,
        quantity: line.quantity,
        lineDiscount: line.lineDiscount,
      })),
      orderDiscount: charges.orderDiscount,
      shippingCharge: charges.shippingCharge,
      packagingCharge: charges.packagingCharge,
    });
    resolved.forEach((line, index) => {
      line.lineTotal = totals.lines[index].lineTotal;
    });
    void resolved;
    return { lines: resolved, totals };
  }

  private async resolveCustomer(
    dto: CreateOrderDto,
  ): Promise<{ id: string; name: string; phone: string; address: string }> {
    const phone = normalizePhone(dto.customerPhone);
    if (dto.customerId) {
      const customer = await this.prisma.customer.findUnique({ where: { id: dto.customerId } });
      if (!customer) throw Errors.validation('Selected customer does not exist');
      return {
        id: customer.id,
        name: dto.customerName.trim(),
        phone,
        address: dto.customerAddress.trim(),
      };
    }
    // Phone numbers are not unique in this business; reuse the most recent record
    // for the phone, otherwise create one.
    const existing = await this.prisma.customer.findFirst({
      where: { phone },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      return { id: existing.id, name: dto.customerName.trim(), phone, address: dto.customerAddress.trim() };
    }
    const created = await this.prisma.customer.create({
      data: {
        name: dto.customerName.trim(),
        phone,
        address: dto.customerAddress.trim(),
        isActive: true,
      },
    });
    return { id: created.id, name: created.name, phone: created.phone, address: dto.customerAddress.trim() };
  }

  async create(dto: CreateOrderDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    if (dto.idempotencyKey) {
      const existing = await this.prisma.order.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
        select: { id: true, storeId: true },
      });
      if (existing) {
        this.logger.log(`Idempotent order replay: ${dto.idempotencyKey}`);
        return this.detail(existing.id, auth);
      }
    }

    const channel = await this.prisma.salesChannel.findUnique({ where: { id: dto.channelId } });
    if (!channel || !channel.isActive) throw Errors.validation('Sales channel is not available');

    const merged = this.mergeItems(dto.items);
    const { lines, totals } = await this.prepareLines(merged, {
      orderDiscount: dto.orderDiscount,
      shippingCharge: dto.shippingCharge,
      packagingCharge: dto.packagingCharge,
    });
    if (compare(totals.totalAmount, '0') < 0) throw Errors.validation('Order total cannot be negative');

    const customer = await this.resolveCustomer(dto);
    const paidAmount = money(dto.paidAmount ?? '0').toDecimalPlaces(2);
    const resultingTotal = totals.totalAmount;
    if (paidAmount.greaterThan(money(resultingTotal))) {
      throw Errors.validation('Paid amount cannot exceed the order total');
    }
    const codAmount = subtract(resultingTotal, paidAmount.toString());
    const orderDate = dto.orderDate ? new Date(dto.orderDate) : new Date();

    let orderId: string;
    try {
      orderId = await this.prisma.$transaction(async (tx) => {
        const orderNumber = await this.sequence.nextFormatted('ORD', ymdCompact(orderDate), tx);
        const order = await tx.order.create({
          data: {
            orderNumber,
            storeId,
            customerId: customer.id,
            channelId: dto.channelId,
            status: 'PENDING',
            orderDate,
            customerName: customer.name,
            customerPhone: customer.phone,
            customerAddress: customer.address,
            subtotal: money(totals.subtotal),
            orderDiscount: money(totals.orderDiscount),
            discountTotal: money(totals.discountTotal),
            shippingCharge: money(totals.shippingCharge),
            packagingCharge: money(totals.packagingCharge),
            totalAmount: money(totals.totalAmount),
            codAmount: money(codAmount),
            paidAmount,
            paymentMethod: dto.paymentMethod ?? 'COD',
            notes: dto.notes ?? null,
            createdById: auth.userId,
            idempotencyKey: dto.idempotencyKey ?? null,
            statusHistory: {
              create: { toStatus: 'PENDING', note: 'Order created', changedById: auth.userId },
            },
          },
        });

        for (let index = 0; index < lines.length; index += 1) {
          const line = lines[index];
          const computed = totals.lines[index];
          const item = await tx.orderItem.create({
            data: {
              orderId: order.id,
              productId: line.variant.product.id,
              variantId: line.variant.id,
              productName: line.variant.product.name,
              baseSku: line.variant.product.baseSku,
              variantSku: line.variant.sku,
              attributeValues: line.attributes as unknown as Prisma.InputJsonValue,
              unitPrice: money(computed.unitPrice),
              quantity: computed.quantity,
              lineDiscount: money(computed.lineDiscount),
              lineTotal: money(computed.lineTotal),
              unitCostSnapshot: line.averageCost ? new Prisma.Decimal(line.averageCost) : null,
            },
          });
          await tx.stockReservation.create({
            data: {
              storeId,
              variantId: line.variant.id,
              orderId: order.id,
              orderItemId: item.id,
              quantity: line.quantity,
              status: 'ACTIVE',
            },
          });
          await this.ledger.reserve(tx, storeId, line.variant.id, line.quantity, {
            type: 'Order',
            id: order.id,
            note: `Reserved for ${orderNumber}`,
            createdById: auth.userId,
          });
        }
        return order.id;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' && dto.idempotencyKey) {
        const existing = await this.prisma.order.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
        if (existing) return this.detail(existing.id, auth);
      }
      throw error;
    }

    await this.audit.recordAuth(auth, {
      action: 'CREATE',
      entityType: 'Order',
      entityId: orderId,
      storeId,
      after: {
        lines: lines.map((line) => ({ sku: line.variant.sku, quantity: line.quantity, unitPrice: line.unitPrice })),
        totalAmount: totals.totalAmount,
        customer: customer.id,
      },
    });
    return this.detail(orderId, auth);
  }

  async update(id: string, dto: UpdateOrderDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { items: true, reservations: true },
    });
    if (!order) throw Errors.notFound('Order');
    if (order.storeId !== storeId) throw Errors.storeForbidden();
    if (['DISPATCHED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'RETURNED', 'CANCELLED'].includes(order.status)) {
      throw new BusinessException(
        'ORDER_LOCKED',
        'Dispatched or closed orders cannot be edited. Use returns/exchanges or authorized corrections.',
        409,
      );
    }
    if (dto.channelId) {
      const channel = await this.prisma.salesChannel.findUnique({ where: { id: dto.channelId } });
      if (!channel || !channel.isActive) throw Errors.validation('Sales channel is not available');
    }

    const usingNewItems = Boolean(dto.items?.length);
    const pricingChanged = usingNewItems || dto.orderDiscount !== undefined ||
      dto.shippingCharge !== undefined || dto.packagingCharge !== undefined;
    // Legacy aggregate discount cannot be split safely. Require an explicit
    // reviewed order-level amount before changing any pricing component.
    if (pricingChanged && order.orderDiscount === null && dto.orderDiscount === undefined) {
      throw Errors.conflict(
        'This legacy order has an unclassified discount. Review its discount breakdown and provide an explicit order discount before repricing.',
        'LEGACY_DISCOUNT_BREAKDOWN_REQUIRED',
      );
    }
    const existingOrderDiscount = order.orderDiscount?.toString() ?? '0';
    let lines: PreparedLine[] | null = null;
    let totals: ReturnType<typeof computeOrderTotals> | null = null;
    if (pricingChanged && usingNewItems) {
      const merged = this.mergeItems(dto.items!);
      const prepared = await this.prepareLines(merged, {
        orderDiscount: dto.orderDiscount ?? existingOrderDiscount,
        shippingCharge: dto.shippingCharge ?? order.shippingCharge.toString(),
        packagingCharge: dto.packagingCharge ?? order.packagingCharge.toString(),
      });
      lines = prepared.lines;
      totals = prepared.totals;
    } else if (pricingChanged) {
      const totalsInput = {
        items: order.items.map((item) => ({
          unitPrice: item.unitPrice.toString(),
          quantity: item.quantity,
          lineDiscount: item.lineDiscount.toString(),
        })),
        orderDiscount: dto.orderDiscount ?? existingOrderDiscount,
        shippingCharge: dto.shippingCharge ?? order.shippingCharge.toString(),
        packagingCharge: dto.packagingCharge ?? order.packagingCharge.toString(),
      };
      totals = computeOrderTotals(totalsInput);
    }

    const customer = dto.customerId
      ? await this.resolveCustomer({
          customerId: dto.customerId,
          customerName: dto.customerName ?? order.customerName,
          customerPhone: dto.customerPhone ?? order.customerPhone,
          customerAddress: dto.customerAddress ?? order.customerAddress,
          channelId: dto.channelId ?? order.channelId,
          items: [],
        })
      : null;

    const paidAmount = money(dto.paidAmount ?? order.paidAmount.toString());
    const resultingTotal = totals?.totalAmount ?? order.totalAmount.toString();
    if (paidAmount.greaterThan(money(resultingTotal))) {
      throw Errors.validation('Paid amount cannot exceed the order total');
    }
    const codAmount = subtract(resultingTotal, paidAmount.toString());

    await this.prisma.$transaction(async (tx) => {
      if (lines) {
        for (const reservation of order.reservations.filter((entry) => entry.status === 'ACTIVE')) {
          await this.ledger.releaseReservation(tx, storeId, reservation.variantId, reservation.quantity, {
            type: 'Order',
            id: order.id,
            note: 'Order edited - reservations recalculated',
            createdById: auth.userId,
          });
          await tx.stockReservation.update({
            where: { id: reservation.id },
            data: { status: 'RELEASED', releasedAt: new Date() },
          });
        }
        await tx.orderItem.deleteMany({ where: { orderId: id } });

        for (let index = 0; index < lines.length; index += 1) {
          const line = lines[index];
          const computed = totals!.lines[index];
          const item = await tx.orderItem.create({
            data: {
              orderId: id,
              productId: line.variant.product.id,
              variantId: line.variant.id,
              productName: line.variant.product.name,
              baseSku: line.variant.product.baseSku,
              variantSku: line.variant.sku,
              attributeValues: line.attributes as unknown as Prisma.InputJsonValue,
              unitPrice: money(computed.unitPrice),
              quantity: computed.quantity,
              lineDiscount: money(computed.lineDiscount),
              lineTotal: money(computed.lineTotal),
              unitCostSnapshot: line.averageCost ? new Prisma.Decimal(line.averageCost) : null,
            },
          });
          await tx.stockReservation.create({
            data: {
              storeId,
              variantId: line.variant.id,
              orderId: id,
              orderItemId: item.id,
              quantity: line.quantity,
              status: 'ACTIVE',
            },
          });
          await this.ledger.reserve(tx, storeId, line.variant.id, line.quantity, {
            type: 'Order',
            id,
            note: `Reserved for ${order.orderNumber} (edited)`,
            createdById: auth.userId,
          });
        }
      }

      await tx.order.update({
        where: { id },
        data: {
          ...(customer ? { customerId: customer.id } : {}),
          ...(dto.customerName === undefined ? {} : { customerName: dto.customerName.trim() }),
          ...(dto.customerPhone === undefined ? {} : { customerPhone: normalizePhone(dto.customerPhone) }),
          ...(dto.customerAddress === undefined ? {} : { customerAddress: dto.customerAddress.trim() }),
          ...(dto.channelId === undefined ? {} : { channelId: dto.channelId }),
          ...(dto.orderDate === undefined ? {} : { orderDate: new Date(dto.orderDate) }),
          ...(dto.notes === undefined ? {} : { notes: dto.notes }),
          ...(dto.paymentMethod === undefined ? {} : { paymentMethod: dto.paymentMethod }),
          ...(totals ? {
            subtotal: money(totals.subtotal),
            orderDiscount: money(totals.orderDiscount),
            discountTotal: money(totals.discountTotal),
            shippingCharge: money(totals.shippingCharge),
            packagingCharge: money(totals.packagingCharge),
            totalAmount: money(totals.totalAmount),
          } : {}),
          paidAmount,
          codAmount: money(codAmount),
          notesList: {
            create: { body: 'Order edited', createdById: auth.userId, isInternal: true },
          },
        },
      });
    });

    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'Order',
      entityId: id,
      storeId,
      before: { totalAmount: order.totalAmount.toString(), itemCount: order.items.length },
      after: { totalAmount: resultingTotal, items: lines?.length ?? order.items.length },
    });
    return this.detail(id, auth);
  }

  async changeStatus(id: string, dto: ChangeOrderStatusDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) throw Errors.notFound('Order');
    if (order.storeId !== storeId) throw Errors.storeForbidden();
    if (dto.status === 'DISPATCHED') {
      throw Errors.validation('Use the dispatch action to dispatch an order');
    }
    if (dto.status === 'CANCELLED') {
      throw Errors.validation('Use the cancel action to cancel an order');
    }
    if (['DELIVERED', 'PARTIALLY_DELIVERED', 'RETURNED'].includes(dto.status)) {
      throw Errors.validation('Record delivery outcomes to move an order into a delivery state');
    }
    if (!canTransitionOrder(order.status, dto.status)) {
      throw Errors.invalidTransition(`Cannot change order status from ${order.status} to ${dto.status}`);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id },
        data: {
          status: dto.status as OrderStatus,
          ...(dto.status === 'DELIVERED' ? { deliveredAt: order.deliveredAt ?? new Date() } : {}),
        },
      });
      await tx.orderStatusHistory.create({
        data: {
          orderId: id,
          fromStatus: order.status,
          toStatus: dto.status as OrderStatus,
          note: dto.note ?? null,
          changedById: auth.userId,
        },
      });
    });
    await this.audit.recordAuth(auth, {
      action: 'STATUS_CHANGE',
      entityType: 'Order',
      entityId: id,
      storeId,
      before: { status: order.status },
      after: { status: dto.status, note: dto.note },
    });
    return this.detail(id, auth);
  }

  async cancel(id: string, reason: string, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { reservations: { where: { status: 'ACTIVE' } } },
    });
    if (!order) throw Errors.notFound('Order');
    if (order.storeId !== storeId) throw Errors.storeForbidden();
    if (!['PENDING', 'CONFIRMED', 'ON_HOLD'].includes(order.status)) {
      throw Errors.conflict('Only orders that have not been dispatched can be cancelled', 'ORDER_NOT_CANCELLABLE');
    }

    await this.prisma.$transaction(async (tx) => {
      for (const reservation of order.reservations) {
        await this.ledger.releaseReservation(tx, storeId, reservation.variantId, reservation.quantity, {
          type: 'Order',
          id: order.id,
          note: `Cancelled: ${reason}`,
          createdById: auth.userId,
        });
        await tx.stockReservation.update({
          where: { id: reservation.id },
          data: { status: 'RELEASED', releasedAt: new Date() },
        });
      }
      await tx.order.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelReason: reason,
          cancelledAt: new Date(),
          cancelledById: auth.userId,
        },
      });
      await tx.orderStatusHistory.create({
        data: {
          orderId: id,
          fromStatus: order.status,
          toStatus: 'CANCELLED',
          note: reason,
          changedById: auth.userId,
        },
      });
    });

    await this.audit.recordAuth(auth, {
      action: 'CANCEL',
      entityType: 'Order',
      entityId: id,
      storeId,
      reason,
      before: { status: order.status },
      after: { status: 'CANCELLED' },
    });
    return this.detail(id, auth);
  }

  async dispatch(id: string, note: string | undefined, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { items: true, reservations: { where: { status: 'ACTIVE' } } },
    });
    if (!order) throw Errors.notFound('Order');
    if (order.storeId !== storeId) throw Errors.storeForbidden();
    if (order.status !== 'CONFIRMED') {
      throw Errors.invalidTransition('Only confirmed orders can be dispatched');
    }
    if (!order.items.length) throw Errors.validation('Order has no items to dispatch');

    await this.prisma.$transaction(async (tx) => {
      for (const item of order.items) {
        if (!item.variantId) throw Errors.validation(`Item ${item.variantSku} is no longer linked to a variant`);
        await this.ledger.dispatch(tx, storeId, item.variantId, item.quantity, {
          type: 'Order',
          id: order.id,
          note: note ?? `Dispatched ${order.orderNumber}`,
          createdById: auth.userId,
        });
      }
      await tx.stockReservation.updateMany({
        where: { orderId: order.id, status: 'ACTIVE' },
        data: { status: 'CONSUMED' },
      });
      await tx.order.update({
        where: { id },
        data: { status: 'DISPATCHED', dispatchedAt: new Date() },
      });
      await tx.orderStatusHistory.create({
        data: {
          orderId: id,
          fromStatus: order.status,
          toStatus: 'DISPATCHED',
          note: note ?? 'All items dispatched together',
          changedById: auth.userId,
        },
      });
    });

    await this.audit.recordAuth(auth, {
      action: 'DISPATCH',
      entityType: 'Order',
      entityId: id,
      storeId,
      after: { status: 'DISPATCHED' },
    });
    return this.detail(id, auth);
  }

  async recordDelivery(id: string, dto: RecordDeliveryDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!order) throw Errors.notFound('Order');
    if (order.storeId !== storeId) throw Errors.storeForbidden();
    if (!['DISPATCHED', 'PARTIALLY_DELIVERED'].includes(order.status)) {
      throw Errors.invalidTransition('Delivery outcomes can only be recorded for dispatched orders');
    }

    const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : new Date();
    let totalDelivered = 0;
    let totalReturned = 0;
    let totalOrdered = 0;
    const accountingLines: Array<{ orderItemId: string; variantId: string; deliveredQty: number; unitPrice: string; lineDiscount: string; unitCost: string }> = [];

    await this.prisma.$transaction(async (tx) => {
      const event = await tx.deliveryEvent.create({
        data: {
          orderId: id,
          outcome: 'PENDING',
          courierStatus: dto.courierStatus ?? null,
          note: dto.note ?? null,
          occurredAt,
          recordedById: auth.userId,
        },
      });

      for (const input of dto.items) {
        const item = order.items.find((entry) => entry.id === input.orderItemId);
        if (!item) throw Errors.validation('Delivery outcome references an item from another order');
        const delivered = input.deliveredQty ?? 0;
        const returned = input.returnedQty ?? 0;
        const refused = input.refusedQty ?? 0;
        const damaged = input.damagedQty ?? 0;
        const lost = input.lostQty ?? 0;
        const totalForLine = delivered + returned + refused + damaged + lost;
        if (totalForLine === 0) continue;
        if (item.deliveredQty + item.returnedQty + totalForLine > item.quantity) {
          throw Errors.validation(
            `Delivery outcomes for ${item.variantSku} exceed the dispatched quantity`,
          );
        }
        if (!item.variantId) throw Errors.validation(`Item ${item.variantSku} has no linked variant`);

        if (delivered > 0) {
          await this.ledger.delivered(tx, storeId, item.variantId, delivered, {
            type: 'OrderDelivery',
            id: event.id,
            note: `Delivered ${order.orderNumber}`,
            createdById: auth.userId,
          });
          const unitCost = await this.variantCost.reduceDelivered(tx, {
            variantId: item.variantId,
            quantity: delivered,
            referenceType: 'OrderDelivery',
            referenceId: event.id,
          });
          accountingLines.push({
            orderItemId: item.id,
            variantId: item.variantId,
            deliveredQty: delivered,
            unitPrice: item.unitPrice.toString(),
            lineDiscount: item.lineDiscount.toString(),
            unitCost: unitCost?.toString() ?? '0',
          });
        }
        if (damaged + lost > 0) {
          await this.ledger.courierLoss(tx, storeId, item.variantId, damaged + lost, {
            type: 'OrderDelivery',
            id: event.id,
            note: `Courier loss/damage for ${order.orderNumber}`,
            createdById: auth.userId,
          });
        }

        const outcome =
          delivered >= item.quantity
            ? 'DELIVERED'
            : returned + refused > 0
              ? 'RETURNED'
              : damaged + lost > 0
                ? 'DAMAGED'
                : 'PENDING';
        await tx.orderItemDeliveryOutcome.create({
          data: {
            orderItemId: item.id,
            outcome,
            deliveredQty: delivered,
            returnedQty: returned,
            refusedQty: refused,
            damagedQty: damaged,
            lostQty: lost,
            note: input.note ?? null,
            recordedById: auth.userId,
            recordedAt: occurredAt,
          },
        });
        await tx.orderItem.update({
          where: { id: item.id },
          data: {
            deliveredQty: item.deliveredQty + delivered,
            returnedQty: item.returnedQty + returned + refused,
            deliveryOutcome: outcome,
          },
        });
        totalDelivered += item.deliveredQty + delivered;
        totalReturned += item.returnedQty + returned + refused + damaged + lost;
        totalOrdered += item.quantity;
      }

      if (totalOrdered === 0) {
        totalOrdered = order.items.reduce((sum, item) => sum + item.quantity, 0);
        totalDelivered = order.items.reduce((sum, item) => sum + item.deliveredQty, 0);
        totalReturned = order.items.reduce((sum, item) => sum + item.returnedQty, 0);
      }

      let nextStatus: OrderStatus = order.status;
      if (totalDelivered >= totalOrdered) nextStatus = 'DELIVERED';
      else if (totalDelivered > 0) nextStatus = 'PARTIALLY_DELIVERED';
      else if (totalReturned >= totalOrdered) nextStatus = 'RETURNED';

      await tx.deliveryEvent.update({
        where: { id: event.id },
        data: {
          outcome:
            nextStatus === 'DELIVERED'
              ? 'DELIVERED'
              : nextStatus === 'RETURNED'
                ? 'RETURNED'
                : 'PENDING',
          deliveredQty: dto.items.reduce((sum, item) => sum + (item.deliveredQty ?? 0), 0),
          returnedQty: dto.items.reduce(
            (sum, item) =>
              sum + (item.returnedQty ?? 0) + (item.refusedQty ?? 0) + (item.damagedQty ?? 0) + (item.lostQty ?? 0),
            0,
          ),
        },
      });

      if (nextStatus !== order.status) {
        await tx.order.update({
          where: { id },
          data: {
            status: nextStatus,
            ...(nextStatus === 'DELIVERED' ? { deliveredAt: order.deliveredAt ?? new Date() } : {}),
            ...(dto.courierStatus ? { courierStatus: dto.courierStatus } : {}),
          },
        });
        await tx.orderStatusHistory.create({
          data: {
            orderId: id,
            fromStatus: order.status,
            toStatus: nextStatus,
            note: dto.note ?? 'Delivery outcomes recorded',
            changedById: auth.userId,
          },
        });
      } else if (dto.courierStatus) {
        await tx.order.update({ where: { id }, data: { courierStatus: dto.courierStatus } });
      }

      if (accountingLines.length > 0) {
        await this.accounting.recordEvent(tx, {
          eventKey: `order-delivery:${event.id}`,
          eventType: 'ORDER_DELIVERED',
          sourceType: 'OrderDelivery',
          sourceId: event.id,
          payload: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            deliveryEventId: event.id,
            occurredAt: occurredAt.toISOString(),
            currency: 'BDT',
            orderDiscount: order.orderDiscount?.toString() ?? null,
            discountBreakdownKnown: order.orderDiscount !== null,
            lines: accountingLines,
          } as unknown as Prisma.InputJsonValue,
        });
      }
    });

    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'Order',
      entityId: id,
      storeId,
      after: { delivery: dto.items, note: dto.note },
    });
    return this.detail(id, auth);
  }

  async addNote(id: string, body: string, isInternal: boolean, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) throw Errors.notFound('Order');
    if (order.storeId !== storeId && !auth.businessWide) throw Errors.storeForbidden();
    await this.prisma.orderNote.create({
      data: { orderId: id, body, isInternal, createdById: auth.userId },
    });
    return this.detail(id, auth);
  }

  /** Small reference payload for the order-entry screen. */
  async meta() {
    const [channels, defaults] = await Promise.all([
      this.prisma.salesChannel.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
      this.prisma.systemSetting.findMany({
        where: {
          key: {
            in: [
              'orders.default_shipping_charge',
              'orders.default_packaging_charge',
              'orders.cod_enabled',
              'business.currency',
              'ui.low_stock_threshold',
            ],
          },
        },
      }),
    ]);
    const settings: Record<string, unknown> = {};
    for (const row of defaults) settings[row.key] = row.value;
    return {
      channels,
      paymentMethods: ['COD', 'CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK'],
      defaults: {
        shippingCharge: String(settings['orders.default_shipping_charge'] ?? '0'),
        packagingCharge: String(settings['orders.default_packaging_charge'] ?? '0'),
        codEnabled: Boolean(settings['orders.cod_enabled'] ?? true),
        currency: String(settings['business.currency'] ?? 'BDT'),
        lowStockThreshold: Number(settings['ui.low_stock_threshold'] ?? 3),
      },
    };
  }

  /**
   * Bulk order creation. Each row is an independent transaction so a failure
   * never rolls back successful rows; the caller gets row-level results and can
   * safely retry only the failed rows using their own idempotency keys.
   */
  async bulkCreate(orders: CreateOrderDto[], auth: AuthContext) {
    const results: Array<{
      index: number;
      status: 'CREATED' | 'FAILED';
      orderId?: string;
      orderNumber?: string;
      error?: { code: string; message: string; details?: unknown };
    }> = [];

    for (const [index, order] of orders.entries()) {
      try {
        const idempotencyKey = order.idempotencyKey ?? `bulk-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`;
        const created = await this.create({ ...order, idempotencyKey }, auth);
        results.push({
          index,
          status: 'CREATED',
          orderId: created.id,
          orderNumber: created.orderNumber,
        });
      } catch (error) {
        if (error instanceof BusinessException) {
          results.push({
            index,
            status: 'FAILED',
            error: { code: error.code, message: error.message, details: error.details },
          });
        } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
          results.push({
            index,
            status: 'FAILED',
            error: { code: 'DATABASE_ERROR', message: error.message },
          });
        } else {
          this.logger.error('Bulk order row failed', error as Error);
          results.push({
            index,
            status: 'FAILED',
            error: { code: 'INTERNAL_ERROR', message: 'Unexpected error creating this order' },
          });
        }
      }
    }

    const created = results.filter((result) => result.status === 'CREATED').length;
    return {
      total: orders.length,
      created,
      failed: orders.length - created,
      results,
    };
  }

  async courierVisibleOrders(auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    return this.prisma.order.findMany({
      where: { storeId, status: { in: ['CONFIRMED', 'DISPATCHED'] } },
      select: { id: true, orderNumber: true, customerName: true, totalAmount: true, status: true },
      take: 100,
      orderBy: { orderDate: 'desc' },
    });
  }
}
