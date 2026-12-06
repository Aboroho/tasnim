import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StoreContextService } from '../../common/services/store-context.service';
import { add, round } from '../../common/money/decimal-string';
import { startOfDay, ymd } from '../../common/utils/date';
import type { AuthContext } from '../../common/auth/auth.types';

const LOW_STOCK_THRESHOLD = 3;

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeContext: StoreContextService,
  ) {}

  async summary(auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const todayStart = startOfDay();
    const todayEnd = new Date(todayStart.getTime() + 86_399_999);

    const [
      todayOrders,
      pendingOrders,
      confirmedOrders,
      dispatchedOrders,
      returnsToReceive,
      returnsToInspect,
      unsettledOrders,
      draftSettlements,
      courierToday,
      balances,
      recentOrders,
      pendingPurchases,
      todayDelivered,
    ] = await Promise.all([
      this.prisma.order.aggregate({
        where: { storeId, orderDate: { gte: todayStart, lte: todayEnd }, status: { not: 'CANCELLED' } },
        _count: { _all: true },
        _sum: { totalAmount: true, codAmount: true, paidAmount: true },
      }),
      this.prisma.order.count({ where: { storeId, status: { in: ['PENDING', 'ON_HOLD'] } } }),
      this.prisma.order.count({ where: { storeId, status: 'CONFIRMED' } }),
      this.prisma.order.count({ where: { storeId, status: { in: ['DISPATCHED', 'PARTIALLY_DELIVERED'] } } }),
      this.prisma.return.count({ where: { storeId, status: { in: ['REQUESTED', 'EXPECTED'] } } }),
      this.prisma.return.count({ where: { storeId, status: 'RECEIVED' } }),
      this.prisma.order.count({
        where: {
          storeId,
          status: { in: ['DELIVERED', 'PARTIALLY_DELIVERED'] },
          courierSettlementStatus: { in: ['UNSETTLED', 'PENDING', 'PARTIAL'] },
        },
      }),
      this.prisma.courierSettlement.count({ where: { status: { in: ['DRAFT', 'PREVIEWED'] } } }),
      this.prisma.courierBooking.count({
        where: { storeId, createdAt: { gte: todayStart, lte: todayEnd } },
      }),
      this.prisma.inventoryBalance.findMany({
        where: { storeId },
        include: {
          variant: {
            select: {
              sku: true,
              product: { select: { name: true } },
              cost: { select: { averageCost: true } },
            },
          },
        },
      }),
      this.prisma.order.findMany({
        where: { storeId },
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: {
          id: true,
          orderNumber: true,
          customerName: true,
          customerPhone: true,
          status: true,
          totalAmount: true,
          codAmount: true,
          orderDate: true,
          channel: { select: { name: true } },
        },
      }),
      this.prisma.purchase.count({
        where: { storeId, status: { in: ['CONFIRMED', 'PARTIALLY_RECEIVED'] } },
      }),
      this.prisma.deliveryEvent.count({
        where: {
          order: { storeId },
          occurredAt: { gte: todayStart, lte: todayEnd },
          outcome: 'DELIVERED',
        },
      }),
    ]);

    let stockValue = '0';
    for (const balance of balances) {
      const average = balance.variant.cost?.averageCost;
      if (average) stockValue = add(stockValue, average.mul(balance.onHand).toString());
    }
    const outOfStock = balances.filter((balance) => balance.onHand - balance.reserved <= 0).length;
    const lowStockBalances = balances
      .map((balance) => ({ balance, available: balance.onHand - balance.reserved }))
      .filter((entry) => entry.available > 0 && entry.available <= LOW_STOCK_THRESHOLD)
      .sort((a, b) => a.available - b.available)
      .slice(0, 10);

    const alerts: Array<{ type: string; severity: 'INFO' | 'WARNING' | 'CRITICAL'; message: string; count: number }> = [];
    if (outOfStock > 0) {
      alerts.push({ type: 'OUT_OF_STOCK', severity: 'WARNING', message: `${outOfStockText(outOfStock)} are out of stock`, count: outOfStock });
    }
    if (lowStockBalances.length > 0) {
      alerts.push({
        type: 'LOW_STOCK',
        severity: 'INFO',
        message: `${lowStockBalances.length} low-stock variants need attention`,
        count: lowStockBalances.length,
      });
    }
    if (unsettledOrders > 0) {
      alerts.push({
        type: 'UNSETTLED_COD',
        severity: 'WARNING',
        message: `${unsettledOrders} delivered orders are not matched to a courier settlement`,
        count: unsettledOrders,
      });
    }
    if (returnsToInspect > 0) {
      alerts.push({
        type: 'RETURNS_TO_INSPECT',
        severity: 'INFO',
        message: `${returnsToInspect} returned parcels await inspection`,
        count: returnsToInspect,
      });
    }
    if (draftSettlements > 0) {
      alerts.push({
        type: 'SETTLEMENTS_DRAFT',
        severity: 'INFO',
        message: `${draftSettlements} courier settlements are waiting for confirmation`,
        count: draftSettlements,
      });
    }

    return {
      storeId,
      date: ymd(),
      today: {
        orders: todayOrders._count._all,
        orderValue: todayOrders._sum.totalAmount?.toString() ?? '0',
        codValue: todayOrders._sum.codAmount?.toString() ?? '0',
        paidValue: todayOrders._sum.paidAmount?.toString() ?? '0',
        deliveredOrders: todayDelivered,
        courierBookings: courierToday,
      },
      pipeline: {
        pendingOrders,
        toDispatch: confirmedOrders,
        inTransit: dispatchedOrders,
        purchasesInProgress: pendingPurchases,
        returnsToReceive,
        returnsToInspect,
      },
      stock: {
        inventoryValue: round(stockValue, 2),
        variantsTracked: balances.length,
        outOfStock,
        lowStockCount: lowStockBalances.length,
        lowStock: lowStockBalances.map(({ balance, available }) => ({
          variantId: balance.variantId,
          sku: balance.variant.sku,
          productName: balance.variant.product.name,
          available,
          onHand: balance.onHand,
        })),
      },
      courier: {
        unsettledOrders,
        draftSettlements,
      },
      alerts,
      recentOrders,
      generatedAt: new Date().toISOString(),
    };
  }

  /** Lightweight counters for permission-aware navigation badges. */
  async badges(auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const [orders, returns, purchases, bookings, settlements] = await Promise.all([
      this.prisma.order.count({ where: { storeId, status: { in: ['PENDING', 'ON_HOLD'] } } }),
      this.prisma.return.count({ where: { storeId, status: { in: ['REQUESTED', 'EXPECTED', 'RECEIVED'] } } }),
      this.prisma.purchase.count({ where: { storeId, status: { in: ['CONFIRMED', 'PARTIALLY_RECEIVED'] } } }),
      this.prisma.courierBooking.count({ where: { storeId, status: { in: ['PENDING', 'BOOKED', 'IN_TRANSIT'] } } }),
      this.prisma.courierSettlement.count({ where: { status: { in: ['DRAFT', 'PREVIEWED'] } } }),
    ]);
    return {
      orders,
      returns,
      purchases,
      courierBookings: bookings,
      settlements,
    };
  }
}

function outOfStockText(count: number): string {
  return count === 1 ? '1 variant' : `${count} variants`;
}
