'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CircleDollarSign,
  PackageX,
  RefreshCw,
  ShoppingBag,
  Truck,
  Undo2,
  Wallet,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, InlineError, PageHeader, StatCard, StatusBadge, TableSkeleton } from '@/components/ui';
import { formatDate, formatMoney, formatNumber, titleCase } from '@/lib/utils';

interface DashboardSummary {
  date: string;
  today: { orders: number; orderValue: string; codValue: string; paidValue: string; deliveredOrders: number; courierBookings: number };
  pipeline: {
    pendingOrders: number;
    toDispatch: number;
    inTransit: number;
    purchasesInProgress: number;
    returnsToReceive: number;
    returnsToInspect: number;
  };
  stock: {
    inventoryValue: string;
    variantsTracked: number;
    outOfStock: number;
    lowStockCount: number;
    lowStock: Array<{ variantId: string; sku: string; productName: string; available: number; onHand: number }>;
  };
  courier: { unsettledOrders: number; draftSettlements: number };
  alerts: Array<{ type: string; severity: 'INFO' | 'WARNING' | 'CRITICAL'; message: string; count: number }>;
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    customerName: string;
    customerPhone: string;
    status: string;
    totalAmount: string;
    codAmount: string;
    orderDate: string;
    channel: { name: string } | null;
  }>;
  generatedAt: string;
}

export default function DashboardPage() {
  const { me, activeStore, can } = useAuth();
  const query = useQuery({
    queryKey: ['dashboard', me?.activeStoreId],
    queryFn: () => api.get<DashboardSummary>('/dashboard/summary'),
    enabled: Boolean(me?.activeStoreId),
    refetchInterval: 120_000,
  });

  if (query.isLoading) {
    return (
      <div>
        <PageHeader title="Dashboard" subtitle="Loading today’s operations…" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Card key={index} className="h-28 animate-pulse" />
          ))}
        </div>
        <Card className="mt-4">
          <TableSkeleton rows={4} cols={5} />
        </Card>
      </div>
    );
  }

  if (query.isError) {
    return (
      <Card className="p-6">
        <InlineError message={errorMessage(query.error)} />
        <Button className="mt-3" onClick={() => query.refetch()}>
          Retry
        </Button>
      </Card>
    );
  }

  const data = query.data!;
  const isToday = data.date;

  return (
    <div>
      <PageHeader
        title={`Good day, ${me?.name.split(' ')[0] ?? 'there'}`}
        subtitle={`${activeStore?.name ?? 'Store'} · ${formatDate(isToday)} · operational snapshot`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => query.refetch()} loading={query.isFetching}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            {can('order.create') ? (
              <Link href="/orders/new">
                <Button size="sm">
                  <ShoppingBag className="h-4 w-4" /> New order
                </Button>
              </Link>
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Orders today"
          value={formatNumber(data.today.orders)}
          hint={`${formatMoney(data.today.orderValue)} order value`}
          icon={<ShoppingBag className="h-4 w-4" />}
        />
        <StatCard
          label="COD to collect"
          value={formatMoney(data.today.codValue)}
          hint={`${formatMoney(data.today.paidValue)} already paid`}
          tone="warning"
          icon={<CircleDollarSign className="h-4 w-4" />}
        />
        <StatCard
          label="Stock value (WAC)"
          value={formatMoney(data.stock.inventoryValue)}
          hint={`${formatNumber(data.stock.variantsTracked)} variants tracked`}
          icon={<Boxes className="h-4 w-4" />}
        />
        <StatCard
          label="Out of stock"
          value={formatNumber(data.stock.outOfStock)}
          hint={`${data.stock.lowStockCount} low-stock variants`}
          tone={data.stock.outOfStock > 0 ? 'destructive' : 'success'}
          icon={<PackageX className="h-4 w-4" />}
        />
      </div>

      {data.alerts.length ? (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {data.alerts.map((alert) => (
            <div
              key={alert.type}
              className="flex items-start gap-3 rounded-xl border bg-card px-4 py-3 text-sm shadow-sm"
            >
              <AlertTriangle
                className={
                  alert.severity === 'CRITICAL'
                    ? 'mt-0.5 h-4 w-4 text-red-600'
                    : alert.severity === 'WARNING'
                      ? 'mt-0.5 h-4 w-4 text-amber-600'
                      : 'mt-0.5 h-4 w-4 text-primary'
                }
              />
              <div className="flex-1">
                <p>{alert.message}</p>
              </div>
              {alert.type === 'LOW_STOCK' || alert.type === 'OUT_OF_STOCK' ? (
                <Link href="/inventory?lowStockOnly=true" className="text-xs font-semibold text-primary">
                  View
                </Link>
              ) : null}
              {alert.type === 'UNSETTLED_COD' || alert.type === 'SETTLEMENTS_DRAFT' ? (
                <Link href="/settlements" className="text-xs font-semibold text-primary">
                  View
                </Link>
              ) : null}
              {alert.type === 'RETURNS_TO_INSPECT' ? (
                <Link href="/returns?status=RECEIVED" className="text-xs font-semibold text-primary">
                  View
                </Link>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Recent orders</CardTitle>
              <p className="text-xs text-muted-foreground">Newest orders in this store</p>
            </div>
            <Link href="/orders" className="text-xs font-semibold text-primary">
              All orders
            </Link>
          </CardHeader>
          {data.recentOrders.length === 0 ? (
            <EmptyState
              title="No orders yet"
              description="Create the first order from a Facebook, website or walk-in sale."
              action={
                can('order.create') ? (
                  <Link href="/orders/new">
                    <Button size="sm">New order</Button>
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Customer</th>
                    <th>Status</th>
                    <th className="text-right">Total</th>
                    <th className="text-right">COD</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-accent/40">
                      <td>
                        <Link href={`/orders/${order.id}`} className="font-medium text-primary">
                          {order.orderNumber}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(order.orderDate)} · {order.channel?.name ?? 'No channel'}
                        </p>
                      </td>
                      <td>
                        <p className="font-medium">{order.customerName}</p>
                        <p className="num text-xs text-muted-foreground">{order.customerPhone}</p>
                      </td>
                      <td>
                        <StatusBadge status={order.status} />
                      </td>
                      <td className="num text-right">{formatMoney(order.totalAmount)}</td>
                      <td className="num text-right">{formatMoney(order.codAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Pipeline</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm">
              <PipelineRow href="/orders?status=PENDING" label="Pending orders" value={data.pipeline.pendingOrders} icon={<ShoppingBag className="h-4 w-4" />} />
              <PipelineRow href="/orders?status=CONFIRMED" label="Ready to dispatch" value={data.pipeline.toDispatch} icon={<Truck className="h-4 w-4" />} />
              <PipelineRow href="/orders?status=DISPATCHED" label="In transit" value={data.pipeline.inTransit} icon={<Truck className="h-4 w-4" />} />
              <PipelineRow href="/purchases" label="Purchases in progress" value={data.pipeline.purchasesInProgress} icon={<Boxes className="h-4 w-4" />} />
              <PipelineRow href="/returns?status=EXPECTED" label="Returns expected" value={data.pipeline.returnsToReceive} icon={<Undo2 className="h-4 w-4" />} />
              <PipelineRow href="/returns?status=RECEIVED" label="Awaiting inspection" value={data.pipeline.returnsToInspect} icon={<Undo2 className="h-4 w-4" />} />
              <PipelineRow href="/settlements" label="Unsettled COD orders" value={data.courier.unsettledOrders} icon={<Wallet className="h-4 w-4" />} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <div>
                <CardTitle>Low stock</CardTitle>
                <p className="text-xs text-muted-foreground">Available units ≤ 3</p>
              </div>
              <Link href="/inventory?lowStockOnly=true" className="text-xs font-semibold text-primary">
                All
              </Link>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.stock.lowStock.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">No low-stock variants. Nicely done.</p>
              ) : (
                data.stock.lowStock.map((row) => (
                  <div key={row.variantId} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium">{row.productName}</p>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">{row.sku}</p>
                    </div>
                    <Badge variant={row.available === 0 ? 'destructive' : 'warning'}>{row.available} left</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <p className="px-1 text-[11px] text-muted-foreground">
            Updated {formatDate(data.generatedAt, true)} · values are operational, not accounting.
          </p>
        </div>
      </div>
    </div>
  );
}

function PipelineRow({
  href,
  label,
  value,
  icon,
}: {
  href: string;
  label: string;
  value: number;
  icon: React.ReactNode;
}) {
  return (
    <Link href={href} className="flex items-center justify-between rounded-lg px-1 py-1 hover:bg-accent/60">
      <span className="flex items-center gap-2 text-muted-foreground">
        {icon}
        {label}
      </span>
      <span className="num flex items-center gap-1 font-semibold">
        {titleCase(String(value))}
        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
      </span>
    </Link>
  );
}
