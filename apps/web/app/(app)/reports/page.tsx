'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Package, TrendingUp } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  InlineError,
  PageHeader,
  Select,
  StatCard,
  TableSkeleton,
  Tabs,
} from '@/components/ui';
import { formatDate, formatMoney, formatNumber, titleCase } from '@/lib/utils';

interface SalesReport {
  range: { from: string; to: string };
  totals: {
    orders: number;
    grossSales: string;
    subtotal: string;
    discounts: string;
    shippingCharges: string;
    packagingCharges: string;
    paidAmount: string;
    codAmount: string;
    deliveredItems: number;
    deliveredRevenue: string;
    returns: number;
    averageOrderValue: string;
  };
  byStatus: Array<{ status: string; orders: number; total: string }>;
  byPaymentMethod: Array<{ method: string; orders: number; total: string }>;
  byChannel: Array<{ channelId: string | null; channel: string; orders: number; total: string }>;
  series: Array<{ bucket: string; orders: number; total: string }>;
}

interface ProductReport {
  basis: string;
  rows: Array<{ variantId: string | null; sku: string; productName: string; quantity: number; deliveredQty: number; returnedQty: number; revenue: string; estimatedCost: string; estimatedMargin: string }>;
  totals: { revenue: string; estimatedCost: string };
}

interface ValuationReport {
  generatedAt: string;
  totals: { totalOnHand: number; totalValue: string; variants: number; lowStock: number; outOfStock: number };
  rows: Array<{ variantId: string; sku: string; productName: string; baseSku: string; onHand: number; reserved: number; available: number; withCourier: number; damaged: number; awaitingInspection: number; averageCost: string; stockValue: string }>;
}

function isoDaysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

export default function ReportsPage() {
  const { can, me } = useAuth();
  const [tab, setTab] = React.useState('sales');
  const [range, setRange] = React.useState('30');
  const [from, setFrom] = React.useState(isoDaysAgo(29));
  const [to, setTo] = React.useState(isoDaysAgo(0));

  React.useEffect(() => {
    if (range === 'custom') return;
    setFrom(isoDaysAgo(Number(range) - 1));
    setTo(isoDaysAgo(0));
  }, [range]);

  const salesQuery = useQuery({
    queryKey: ['report-sales', me?.activeStoreId, from, to],
    queryFn: () => api.get<SalesReport>('/reports/sales', { from, to }),
    enabled: Boolean(me?.activeStoreId) && tab === 'sales',
  });
  const productsQuery = useQuery({
    queryKey: ['report-products', me?.activeStoreId, from, to],
    queryFn: () => api.get<ProductReport>('/reports/products', { from, to }),
    enabled: Boolean(me?.activeStoreId) && tab === 'products',
  });
  const valuationQuery = useQuery({
    queryKey: ['report-valuation', me?.activeStoreId],
    queryFn: () => api.get<ValuationReport>('/reports/inventory-valuation'),
    enabled: Boolean(me?.activeStoreId) && tab === 'valuation',
  });

  if (!can('report.view')) {
    return <p className="text-sm text-muted-foreground">You do not have permission to view reports.</p>;
  }

  const sales = salesQuery.data;
  const products = productsQuery.data;
  const valuation = valuationQuery.data;
  const error = salesQuery.error ?? productsQuery.error ?? valuationQuery.error;

  return (
    <div>
      <PageHeader title="Reports" subtitle="Operational truth for sales, products and stock value" />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Tabs
          tabs={[
            { value: 'sales', label: 'Sales' },
            { value: 'products', label: 'Products' },
            { value: 'valuation', label: 'Stock value' },
          ]}
          value={tab}
          onChange={setTab}
        />
        {tab !== 'valuation' ? (
          <div className="flex items-center gap-2">
            <Select value={range} onChange={(event) => setRange(event.target.value)} className="w-32">
              <option value="1">Today</option>
              <option value="7">7 days</option>
              <option value="30">30 days</option>
              <option value="90">90 days</option>
              <option value="custom">Custom</option>
            </Select>
            {range === 'custom' ? (
              <>
                <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="h-9 rounded-lg border bg-background px-2 text-xs" />
                <input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="h-9 rounded-lg border bg-background px-2 text-xs" />
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      <InlineError message={error ? errorMessage(error) : null} />

      {tab === 'sales' ? (
        salesQuery.isLoading || !sales ? (
          <Card><TableSkeleton rows={5} cols={4} /></Card>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <StatCard label="Gross sales" value={formatMoney(sales.totals.grossSales)} hint={`${sales.totals.orders} orders`} icon={<TrendingUp className="h-4 w-4" />} />
              <StatCard label="Delivered revenue" value={formatMoney(sales.totals.deliveredRevenue)} hint={`${sales.totals.deliveredItems} units`} tone="success" />
              <StatCard label="Average order" value={formatMoney(sales.totals.averageOrderValue)} />
              <StatCard label="Returns" value={String(sales.totals.returns)} tone={sales.totals.returns ? 'warning' : 'default'} />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader><CardTitle>By status</CardTitle></CardHeader>
                <CardContent className="space-y-1 text-sm">
                  {sales.byStatus.map((row) => (
                    <div key={row.status} className="flex items-center justify-between border-t py-1 first:border-0">
                      <span className="text-xs">{titleCase(row.status)} <span className="text-muted-foreground">· {row.orders}</span></span>
                      <span className="num text-xs">{formatMoney(row.total)}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle>By payment method</CardTitle></CardHeader>
                <CardContent className="space-y-1 text-sm">
                  {sales.byPaymentMethod.map((row) => (
                    <div key={row.method} className="flex items-center justify-between border-t py-1 first:border-0">
                      <span className="text-xs">{titleCase(row.method)} <span className="text-muted-foreground">· {row.orders}</span></span>
                      <span className="num text-xs">{formatMoney(row.total)}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle>By channel</CardTitle></CardHeader>
                <CardContent className="space-y-1 text-sm">
                  {sales.byChannel.map((row) => (
                    <div key={row.channel} className="flex items-center justify-between border-t py-1 first:border-0">
                      <span className="text-xs">{row.channel} <span className="text-muted-foreground">· {row.orders}</span></span>
                      <span className="num text-xs">{formatMoney(row.total)}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle>Money breakdown</CardTitle></CardHeader>
                <CardContent className="space-y-1 text-sm">
                  {[
                    ['Subtotal', sales.totals.subtotal],
                    ['Discounts', sales.totals.discounts],
                    ['Shipping', sales.totals.shippingCharges],
                    ['Packaging', sales.totals.packagingCharges],
                    ['Paid', sales.totals.paidAmount],
                    ['COD outstanding', sales.totals.codAmount],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between border-t py-1 first:border-0">
                      <span className="text-xs text-muted-foreground">{label}</span>
                      <span className="num text-xs">{formatMoney(value)}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader><CardTitle>Daily series</CardTitle></CardHeader>
              <CardContent className="max-h-64 overflow-auto">
                {sales.series.length ? sales.series.map((row) => (
                  <div key={row.bucket} className="flex items-center justify-between border-t py-1 text-xs first:border-0">
                    <span>{formatDate(row.bucket)}</span>
                    <span className="num">{row.orders ?? 0} orders · {formatMoney(row.total ?? '0')}</span>
                  </div>
                )) : <p className="text-xs text-muted-foreground">No orders in this range.</p>}
              </CardContent>
            </Card>
          </div>
        )
      ) : null}

      {tab === 'products' ? (
        productsQuery.isLoading || !products ? (
          <Card><TableSkeleton rows={5} cols={4} /></Card>
        ) : products.rows.length === 0 ? (
          <Card><EmptyState title="No product performance" description="No delivered or ordered items in this range." icon={<Package className="h-5 w-5" />} /></Card>
        ) : (
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Product performance</CardTitle>
              <div className="flex gap-2">
                <Badge variant="outline">Basis: {products.basis}</Badge>
                <Badge>Revenue {formatMoney(products.totals.revenue)}</Badge>
              </div>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="text-right">Ordered</th>
                    <th className="text-right">Delivered</th>
                    <th className="text-right">Returned</th>
                    <th className="text-right">Revenue</th>
                    <th className="text-right">Est. cost</th>
                    <th className="text-right">Est. margin</th>
                  </tr>
                </thead>
                <tbody>
                  {products.rows.map((row) => (
                    <tr key={`${row.variantId}-${row.sku}`}>
                      <td>
                        <p className="text-sm">{row.productName}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">{row.sku}</p>
                      </td>
                      <td className="num text-right">{row.quantity}</td>
                      <td className="num text-right">{row.deliveredQty}</td>
                      <td className="num text-right">{row.returnedQty}</td>
                      <td className="num text-right">{formatMoney(row.revenue)}</td>
                      <td className="num text-right">{formatMoney(row.estimatedCost)}</td>
                      <td className={`num text-right ${Number(row.estimatedMargin) < 0 ? 'text-destructive' : 'text-emerald-700'}`}>{formatMoney(row.estimatedMargin)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      ) : null}

      {tab === 'valuation' ? (
        valuationQuery.isLoading || !valuation ? (
          <Card><TableSkeleton rows={5} cols={4} /></Card>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <StatCard label="Stock value" value={formatMoney(valuation.totals.totalValue)} hint="Weighted average cost" icon={<BarChart3 className="h-4 w-4" />} />
              <StatCard label="On hand" value={formatNumber(valuation.totals.totalOnHand)} hint={`${valuation.totals.variants} variants`} />
              <StatCard label="Low stock" value={String(valuation.totals.lowStock)} tone="warning" />
              <StatCard label="Out of stock" value={String(valuation.totals.outOfStock)} tone="destructive" />
            </div>
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>Valuation detail</CardTitle>
                <p className="text-[11px] text-muted-foreground">Generated {formatDate(valuation.generatedAt, true)}</p>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Variant</th>
                      <th className="text-right">On hand</th>
                      <th className="text-right">Reserved</th>
                      <th className="text-right">Available</th>
                      <th className="hide-mobile text-right">Courier</th>
                      <th className="text-right">Avg cost</th>
                      <th className="text-right">Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {valuation.rows.map((row) => (
                      <tr key={row.variantId}>
                        <td>
                          <p className="text-sm">{row.productName}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">{row.sku}</p>
                        </td>
                        <td className="num text-right">{row.onHand}</td>
                        <td className="num text-right">{row.reserved}</td>
                        <td className="num text-right">{row.available}</td>
                        <td className="num text-right hide-mobile">{row.withCourier}</td>
                        <td className="num text-right">{formatMoney(row.averageCost)}</td>
                        <td className="num text-right font-medium">{formatMoney(row.stockValue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )
      ) : null}
    </div>
  );
}
