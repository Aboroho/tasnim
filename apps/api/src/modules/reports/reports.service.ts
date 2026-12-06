import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StoreContextService } from '../../common/services/store-context.service';
import { Errors } from '../../common/errors/business.exception';
import { addDays, endOfDay, parseDateOnly, startOfDay, ymd } from '../../common/utils/date';
import { add, round, subtract } from '../../common/money/decimal-string';
import type { AuthContext } from '../../common/auth/auth.types';
import type {
  DateRangeQueryDto,
  ProductPerformanceQueryDto,
  SalesReportQueryDto,
  StockMovementReportQueryDto,
} from './dto/report.dto';

export interface ResolvedRange {
  from: Date;
  to: Date;
  fromYmd: string;
  toYmd: string;
}

export function resolveRange(query: DateRangeQueryDto): ResolvedRange {
  const to = query.to ? endOfDay(parseDateOnly(query.to)) : endOfDay();
  const from = query.from ? startOfDay(parseDateOnly(query.from)) : startOfDay(addDays(to, -29));
  if (from > to) throw Errors.validation('Start date must be before end date');
  const diffDays = Math.round((to.getTime() - from.getTime()) / 86_400_000);
  if (diffDays > 366 * 3) throw Errors.validation('Report range cannot exceed three years');
  return { from, to, fromYmd: ymd(from), toYmd: ymd(to) };
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeContext: StoreContextService,
  ) {}

  private storeId(auth: AuthContext) {
    return this.storeContext.requireActiveStore(auth);
  }

  private async dailySeries(storeId: string, range: ResolvedRange, groupBy: 'day' | 'month' = 'day') {
    // A bound parameter, not Prisma.raw: DATE_FORMAT's format string must be
    // quoted, and raw interpolation emitted `DATE_FORMAT(col, %Y-%m-%d)`,
    // which is invalid SQL.
    const unit = groupBy === 'month' ? '%Y-%m' : '%Y-%m-%d';
    const rows = await this.prisma.$queryRaw<Array<{ bucket: string; orders: bigint; total: Prisma.Decimal }>>(Prisma.sql`
      SELECT DATE_FORMAT(\`orderDate\`, ${unit}) AS bucket,
             COUNT(*) AS orders,
             COALESCE(SUM(\`totalAmount\`), 0) AS total
      FROM \`Order\`
      WHERE \`storeId\` = ${storeId}
        AND \`orderDate\` >= ${range.from}
        AND \`orderDate\` <= ${range.to}
        AND \`status\` <> 'CANCELLED'
      GROUP BY bucket
      ORDER BY bucket ASC
    `);
    return rows.map((row) => ({
      bucket: row.bucket,
      orders: Number(row.orders),
      total: row.total?.toString() ?? '0',
    }));
  }

  async sales(query: SalesReportQueryDto, auth: AuthContext) {
    const storeId = this.storeId(auth);
    const range = resolveRange(query);
    const where: Prisma.OrderWhereInput = {
      storeId,
      orderDate: { gte: range.from, lte: range.to },
    };
    const activeWhere: Prisma.OrderWhereInput = { ...where, status: { not: 'CANCELLED' } };

    const [orderAgg, statusGroups, paymentGroups, channelGroups, deliveredAgg, returns, daily] = await Promise.all([
      this.prisma.order.aggregate({
        where: activeWhere,
        _count: { _all: true },
        _sum: {
          totalAmount: true,
          subtotal: true,
          discountTotal: true,
          shippingCharge: true,
          packagingCharge: true,
          paidAmount: true,
          codAmount: true,
        },
      }),
      this.prisma.order.groupBy({
        by: ['status'],
        where,
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      this.prisma.order.groupBy({
        by: ['paymentMethod'],
        where: activeWhere,
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      this.prisma.order.groupBy({
        by: ['channelId'],
        where: activeWhere,
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      this.prisma.orderItem.aggregate({
        where: {
          order: {
            storeId,
            orderDate: { gte: range.from, lte: range.to },
            status: { in: ['DELIVERED', 'PARTIALLY_DELIVERED'] },
          },
          deliveredQty: { gt: 0 },
        },
        _sum: { deliveredQty: true, unitPrice: true, unitCostSnapshot: true },
      }),
      this.prisma.return.aggregate({
        where: { storeId, createdAt: { gte: range.from, lte: range.to }, status: { not: 'CANCELLED' } },
        _count: { _all: true },
      }),
      this.dailySeries(storeId, range, query.groupBy ?? 'day'),
    ]);

    const channels = await this.prisma.salesChannel.findMany({
      where: { id: { in: channelGroups.map((group) => group.channelId).filter((id): id is string => Boolean(id)) } },
    });
    const channelNames = new Map(channels.map((channel) => [channel.id, channel.name]));

    const deliveredValue = await this.prisma.$queryRaw<Array<{ value: Prisma.Decimal }>>(Prisma.sql`
      SELECT COALESCE(SUM(oi.\`deliveredQty\` * oi.\`unitPrice\`), 0) AS value
      FROM \`OrderItem\` oi
      JOIN \`Order\` o ON o.\`id\` = oi.\`orderId\`
      WHERE o.\`storeId\` = ${storeId}
        AND o.\`orderDate\` >= ${range.from}
        AND o.\`orderDate\` <= ${range.to}
        AND o.\`status\` IN ('DELIVERED','PARTIALLY_DELIVERED')
        AND oi.\`deliveredQty\` > 0
    `);

    return {
      range: { from: range.fromYmd, to: range.toYmd },
      totals: {
        orders: orderAgg._count._all,
        grossSales: orderAgg._sum.totalAmount?.toString() ?? '0',
        subtotal: orderAgg._sum.subtotal?.toString() ?? '0',
        discounts: orderAgg._sum.discountTotal?.toString() ?? '0',
        shippingCharges: orderAgg._sum.shippingCharge?.toString() ?? '0',
        packagingCharges: orderAgg._sum.packagingCharge?.toString() ?? '0',
        paidAmount: orderAgg._sum.paidAmount?.toString() ?? '0',
        codAmount: orderAgg._sum.codAmount?.toString() ?? '0',
        deliveredItems: deliveredAgg._sum.deliveredQty ?? 0,
        deliveredRevenue: deliveredValue[0]?.value?.toString() ?? '0',
        returns: returns._count._all,
        averageOrderValue: orderAgg._count._all
          ? round((orderAgg._sum.totalAmount ?? new Prisma.Decimal(0)).div(orderAgg._count._all).toString(), 2)
          : '0',
      },
      byStatus: statusGroups.map((group) => ({
        status: group.status,
        orders: group._count._all,
        total: group._sum.totalAmount?.toString() ?? '0',
      })),
      byPaymentMethod: paymentGroups.map((group) => ({
        method: group.paymentMethod,
        orders: group._count._all,
        total: group._sum.totalAmount?.toString() ?? '0',
      })),
      byChannel: channelGroups.map((group) => ({
        channelId: group.channelId,
        channel: group.channelId ? channelNames.get(group.channelId) ?? 'Unknown' : 'No channel',
        orders: group._count._all,
        total: group._sum.totalAmount?.toString() ?? '0',
      })),
      series: daily,
    };
  }

  async productPerformance(query: ProductPerformanceQueryDto, auth: AuthContext) {
    const storeId = this.storeId(auth);
    const range = resolveRange(query);
    const ordered = (query.basis ?? 'DELIVERED') === 'ORDERED';
    const items = await this.prisma.orderItem.findMany({
      where: {
        order: {
          storeId,
          orderDate: { gte: range.from, lte: range.to },
          ...(ordered ? { status: { not: 'CANCELLED' } } : { status: { in: ['DELIVERED', 'PARTIALLY_DELIVERED'] } }),
        },
      },
      select: {
        variantId: true,
        productName: true,
        variantSku: true,
        quantity: true,
        deliveredQty: true,
        returnedQty: true,
        unitPrice: true,
        lineTotal: true,
        unitCostSnapshot: true,
      },
    });

    const map = new Map<
      string,
      {
        variantId: string | null;
        sku: string;
        productName: string;
        quantity: number;
        deliveredQty: number;
        returnedQty: number;
        revenue: string;
        estimatedCost: string;
        estimatedMargin: string;
      }
    >();

    for (const item of items) {
      const key = item.variantId ?? `deleted:${item.variantSku}`;
      const entry =
        map.get(key) ??
        {
          variantId: item.variantId,
          sku: item.variantSku,
          productName: item.productName,
          quantity: 0,
          deliveredQty: 0,
          returnedQty: 0,
          revenue: '0',
          estimatedCost: '0',
          estimatedMargin: '0',
        };
      entry.quantity += item.quantity;
      entry.deliveredQty += item.deliveredQty;
      entry.returnedQty += item.returnedQty;
      const revenue = item.unitPrice.mul(item.deliveredQty).toString();
      const cost = item.unitCostSnapshot?.mul(item.deliveredQty).toString() ?? '0';
      entry.revenue = add(entry.revenue, revenue);
      entry.estimatedCost = add(entry.estimatedCost, cost);
      map.set(key, entry);
    }

    const rows = [...map.values()].map((entry) => ({
      ...entry,
      estimatedMargin: subtract(entry.revenue, entry.estimatedCost),
    }));
    rows.sort((a, b) => Number(b.revenue) - Number(a.revenue));

    return {
      range: { from: range.fromYmd, to: range.toYmd },
      basis: ordered ? 'ORDERED' : 'DELIVERED',
      rows: rows.slice(0, 100),
      totals: {
        revenue: rows.reduce((sum, row) => add(sum, row.revenue), '0'),
        estimatedCost: rows.reduce((sum, row) => add(sum, row.estimatedCost), '0'),
      },
    };
  }

  async inventoryValuation(auth: AuthContext) {
    const storeId = this.storeId(auth);
    const balances = await this.prisma.inventoryBalance.findMany({
      where: { storeId },
      include: {
        variant: {
          select: {
            id: true,
            sku: true,
            status: true,
            cost: { select: { averageCost: true, totalQuantity: true, totalValue: true } },
            product: { select: { id: true, name: true, baseSku: true, status: true } },
          },
        },
      },
    });
    let totalValue = '0';
    let totalOnHand = 0;
    let lowStock = 0;
    let outOfStock = 0;
    const threshold = 3;
    const rows = balances.map((balance) => {
      const average = balance.variant.cost?.averageCost ?? new Prisma.Decimal(0);
      const available = balance.onHand - balance.reserved;
      const value = average.mul(balance.onHand);
      totalValue = add(totalValue, value.toString());
      totalOnHand += balance.onHand;
      if (available <= 0) outOfStock += 1;
      else if (available <= threshold) lowStock += 1;
      return {
        storeId,
        variantId: balance.variantId,
        sku: balance.variant.sku,
        productName: balance.variant.product.name,
        baseSku: balance.variant.product.baseSku,
        productStatus: balance.variant.product.status,
        variantStatus: balance.variant.status,
        onHand: balance.onHand,
        reserved: balance.reserved,
        available,
        inTransit: balance.inTransitOut,
        withCourier: balance.withCourier,
        awaitingInspection: balance.awaitingInspection,
        damaged: balance.damaged,
        averageCost: average.toString(),
        stockValue: value.toFixed(2),
      };
    });
    rows.sort((a, b) => Number(b.stockValue) - Number(a.stockValue));
    return {
      storeId,
      generatedAt: new Date().toISOString(),
      totals: {
        totalOnHand,
        totalValue,
        variants: rows.length,
        lowStock,
        outOfStock,
      },
      rows,
    };
  }

  async purchases(query: DateRangeQueryDto, auth: AuthContext) {
    const storeId = this.storeId(auth);
    const range = resolveRange(query);
    const [statusGroups, supplierGroups, receipts, receiptItems] = await Promise.all([
      this.prisma.purchase.groupBy({
        by: ['status'],
        where: { storeId, purchaseDate: { gte: range.from, lte: range.to } },
        _count: { _all: true },
        _sum: { subtotal: true, additionalCostTotal: true, inventoryCostTotal: true },
      }),
      this.prisma.purchase.groupBy({
        by: ['supplierId'],
        where: { storeId, purchaseDate: { gte: range.from, lte: range.to } },
        _count: { _all: true },
        _sum: { subtotal: true, additionalCostTotal: true, inventoryCostTotal: true },
      }),
      this.prisma.purchaseReceipt.count({
        where: { storeId, receivedAt: { gte: range.from, lte: range.to } },
      }),
      this.prisma.purchaseReceiptItem.aggregate({
        where: {
          receipt: { storeId, receivedAt: { gte: range.from, lte: range.to } },
        },
        _sum: { receivedQty: true, damagedQty: true, rejectedQty: true },
      }),
    ]);

    const suppliers = await this.prisma.supplier.findMany({
      where: { id: { in: supplierGroups.map((group) => group.supplierId) } },
      select: { id: true, name: true },
    });
    const names = new Map(suppliers.map((supplier) => [supplier.id, supplier.name]));

    return {
      range: { from: range.fromYmd, to: range.toYmd },
      totals: {
        purchases: statusGroups.reduce((sum, group) => sum + group._count._all, 0),
        subtotal: statusGroups.reduce((sum, group) => add(sum, group._sum.subtotal?.toString() ?? '0'), '0'),
        additionalCosts: statusGroups.reduce(
          (sum, group) => add(sum, group._sum.additionalCostTotal?.toString() ?? '0'),
          '0',
        ),
        inventoryCost: statusGroups.reduce(
          (sum, group) => add(sum, group._sum.inventoryCostTotal?.toString() ?? '0'),
          '0',
        ),
      },
      byStatus: statusGroups.map((group) => ({
        status: group.status,
        count: group._count._all,
        subtotal: group._sum.subtotal?.toString() ?? '0',
        additionalCosts: group._sum.additionalCostTotal?.toString() ?? '0',
        inventoryCost: group._sum.inventoryCostTotal?.toString() ?? '0',
      })),
      bySupplier: supplierGroups.map((group) => ({
        supplierId: group.supplierId,
        supplier: names.get(group.supplierId) ?? 'Unknown',
        count: group._count._all,
        subtotal: group._sum.subtotal?.toString() ?? '0',
        additionalCosts: group._sum.additionalCostTotal?.toString() ?? '0',
        inventoryCost: group._sum.inventoryCostTotal?.toString() ?? '0',
      })),
      receipts: {
        count: receipts,
        receivedQty: receiptItems._sum.receivedQty ?? 0,
        damagedQty: receiptItems._sum.damagedQty ?? 0,
        rejectedQty: receiptItems._sum.rejectedQty ?? 0,
      },
    };
  }

  async returns(query: DateRangeQueryDto, auth: AuthContext) {
    const storeId = this.storeId(auth);
    const range = resolveRange(query);
    const records = await this.prisma.return.findMany({
      where: { storeId, createdAt: { gte: range.from, lte: range.to } },
      include: { items: true, order: { select: { orderNumber: true } } },
    });
    const byReason = new Map<string, { reason: string; count: number; expected: number; received: number; accepted: number; rejected: number }>();
    const byStatus = new Map<string, number>();
    let expected = 0;
    let received = 0;
    let accepted = 0;
    let rejected = 0;
    for (const record of records) {
      byStatus.set(record.status, (byStatus.get(record.status) ?? 0) + 1);
      const entry =
        byReason.get(record.reason) ??
        { reason: record.reason, count: 0, expected: 0, received: 0, accepted: 0, rejected: 0 };
      entry.count += 1;
      for (const item of record.items) {
        entry.expected += item.expectedQty;
        entry.received += item.receivedQty;
        entry.accepted += item.acceptedQty;
        entry.rejected += item.rejectedQty + item.damagedQty;
        expected += item.expectedQty;
        received += item.receivedQty;
        accepted += item.acceptedQty;
        rejected += item.rejectedQty + item.damagedQty;
      }
      byReason.set(record.reason, entry);
    }
    return {
      range: { from: range.fromYmd, to: range.toYmd },
      totals: { returns: records.length, expected, received, accepted, rejected },
      byStatus: [...byStatus.entries()].map(([status, count]) => ({ status, count })),
      byReason: [...byReason.values()],
      recent: records.slice(0, 20).map((record) => ({
        id: record.id,
        reference: record.reference,
        orderNumber: record.order.orderNumber,
        status: record.status,
        reason: record.reason,
        createdAt: record.createdAt,
      })),
    };
  }

  async settlements(query: DateRangeQueryDto, auth: AuthContext) {
    if (!auth.businessWide && !auth.permissions.includes('settlement.view')) {
      return { restricted: true, message: 'Settlement reporting requires settlement.view' };
    }
    const range = resolveRange(query);
    const groups = await this.prisma.courierSettlement.groupBy({
      by: ['status'],
      where: { createdAt: { gte: range.from, lte: range.to } },
      _count: { _all: true },
      _sum: {
        collectedTotal: true,
        courierChargeTotal: true,
        returnChargeTotal: true,
        otherDeductionTotal: true,
        netPayableTotal: true,
      },
    });
    const batches = await this.prisma.courierSettlement.findMany({
      where: { createdAt: { gte: range.from, lte: range.to } },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        reference: true,
        paymentId: true,
        status: true,
        settlementDate: true,
        collectedTotal: true,
        courierChargeTotal: true,
        returnChargeTotal: true,
        otherDeductionTotal: true,
        netPayableTotal: true,
        matchedLineCount: true,
        unmatchedLineCount: true,
        _count: { select: { allocations: true } },
      },
    });
    return {
      range: { from: range.fromYmd, to: range.toYmd },
      totals: {
        collected: groups.reduce((sum, group) => add(sum, group._sum.collectedTotal?.toString() ?? '0'), '0'),
        deliveryCharges: groups.reduce((sum, group) => add(sum, group._sum.courierChargeTotal?.toString() ?? '0'), '0'),
        returnCharges: groups.reduce((sum, group) => add(sum, group._sum.returnChargeTotal?.toString() ?? '0'), '0'),
        otherDeductions: groups.reduce((sum, group) => add(sum, group._sum.otherDeductionTotal?.toString() ?? '0'), '0'),
        netPayable: groups.reduce((sum, group) => add(sum, group._sum.netPayableTotal?.toString() ?? '0'), '0'),
      },
      byStatus: groups.map((group) => ({
        status: group.status,
        batches: group._count._all,
        netPayable: group._sum.netPayableTotal?.toString() ?? '0',
      })),
      batches: batches.map((batch) => ({
        ...batch,
        collectedTotal: batch.collectedTotal.toString(),
        courierChargeTotal: batch.courierChargeTotal.toString(),
        returnChargeTotal: batch.returnChargeTotal.toString(),
        otherDeductionTotal: batch.otherDeductionTotal.toString(),
        netPayableTotal: batch.netPayableTotal.toString(),
        allocatedOrders: batch._count.allocations,
      })),
    };
  }

  async customers(query: DateRangeQueryDto, auth: AuthContext) {
    const storeId = this.storeId(auth);
    const range = resolveRange(query);
    const [top, newCustomers, customerGroups] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['customerId'],
        where: {
          storeId,
          orderDate: { gte: range.from, lte: range.to },
          status: { not: 'CANCELLED' },
        },
        _count: { _all: true },
        _sum: { totalAmount: true },
        orderBy: { _sum: { totalAmount: 'desc' } },
        take: 25,
      }),
      this.prisma.customer.count({ where: { createdAt: { gte: range.from, lte: range.to } } }),
      this.prisma.customer.count(),
    ]);
    const customerIds = top
      .map((group) => group.customerId)
      .filter((id): id is string => Boolean(id));
    const customers = await this.prisma.customer.findMany({
      where: { id: { in: customerIds } },
      select: { id: true, name: true, phone: true, address: true },
    });
    const map = new Map(customers.map((customer) => [customer.id, customer]));
    return {
      range: { from: range.fromYmd, to: range.toYmd },
      totals: { customers: customerGroups, newCustomers },
      topCustomers: top.map((group) => ({
        customerId: group.customerId,
        ...(group.customerId ? map.get(group.customerId) ?? {} : {}),
        orders: group._count._all,
        total: group._sum.totalAmount?.toString() ?? '0',
      })),
    };
  }

  async stockMovements(query: StockMovementReportQueryDto, auth: AuthContext) {
    const storeId = this.storeId(auth);
    const range = resolveRange(query);
    const where: Prisma.InventoryMovementWhereInput = {
      storeId,
      createdAt: { gte: range.from, lte: range.to },
      ...(query.movementType
        ? { type: query.movementType as Prisma.InventoryMovementWhereInput['type'] }
        : {}),
    };
    const groups = await this.prisma.inventoryMovement.groupBy({
      by: ['type'],
      where,
      _count: { _all: true },
      _sum: {
        onHandDelta: true,
        reservedDelta: true,
        damagedDelta: true,
        awaitingInspectionDelta: true,
        withCourierDelta: true,
        inTransitOutDelta: true,
      },
    });
    const recent = await this.prisma.inventoryMovement.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { variant: { select: { sku: true, product: { select: { name: true } } } } },
    });
    return {
      range: { from: range.fromYmd, to: range.toYmd },
      byType: groups.map((group) => ({
        type: group.type,
        movements: group._count?._all ?? 0,
        quantity: group._sum?.onHandDelta ?? 0,
        onHandDelta: group._sum?.onHandDelta ?? 0,
        reservedDelta: group._sum?.reservedDelta ?? 0,
        damagedDelta: group._sum?.damagedDelta ?? 0,
        awaitingInspectionDelta: group._sum?.awaitingInspectionDelta ?? 0,
        withCourierDelta: group._sum?.withCourierDelta ?? 0,
        inTransitOutDelta: group._sum?.inTransitOutDelta ?? 0,
      })),
      recent: recent.map((movement) => ({
        id: movement.id,
        type: movement.type,
        sku: movement.variant.sku,
        productName: movement.variant.product.name,
        onHandDelta: movement.onHandDelta,
        onHandAfter: movement.onHandAfter,
        withCourierDelta: movement.withCourierDelta,
        inTransitOutDelta: movement.inTransitOutDelta,
        referenceType: movement.referenceType,
        referenceId: movement.referenceId,
        note: movement.note,
        createdAt: movement.createdAt,
      })),
    };
  }
}
