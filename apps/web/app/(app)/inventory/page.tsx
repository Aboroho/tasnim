'use client';
/* eslint-disable @next/next/no-img-element */

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Boxes, ChevronDown, ChevronRight, Plus, Search, SlidersHorizontal, Truck } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/app/providers';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  EmptyState,
  Field,
  Input,
  InlineError,
  PageHeader,
  Pagination,
  Select,
  StatusBadge,
  TableSkeleton,
  Tabs,
  Textarea,
} from '@/components/ui';
import { formatDate, formatMoney, formatNumber, titleCase } from '@/lib/utils';
import { ProductPicker, type PickerVariant } from '@/components/product-picker';

interface BalanceRow {
  variantId: string;
  sku: string;
  productName: string;
}
interface InventoryVariantRow {
  variantId: string;
  sku: string;
  status: string;
  attributes: Array<{ name: string; value: string }>;
  onHand: number;
  reserved: number;
  available: number;
  damaged: number;
  awaitingInspection: number;
  withCourier: number;
  inTransitOut: number;
  averageCost: string | null;
}
interface InventoryProductRow {
  productId: string;
  productName: string;
  baseSku: string;
  status: string;
  image: string | null;
  variantCount: number;
  totals: Omit<InventoryVariantRow, 'variantId' | 'sku' | 'status' | 'attributes' | 'averageCost'>;
  variants: InventoryVariantRow[];
}

interface Summary {
  onHand: number;
  reserved: number;
  available: number;
  damaged: number;
  awaitingInspection: number;
  withCourier: number;
  inTransitOut: number;
  lowStockCount: number;
  lowStockThreshold: number;
  activeSkusWithStock: number;
  stockValue: string;
}

interface Movement {
  id: string;
  type: string;
  quantity: number;
  onHandDelta: number;
  onHandAfter: number;
  referenceType: string | null;
  note: string | null;
  createdAt: string;
  variant: { sku: string; product: { name: string } };
  store: { code: string };
}

interface Transfer {
  id: string;
  reference: string;
  status: string;
  fromStore: { code: string; name: string };
  toStore: { code: string; name: string };
  items: Array<{ id: string; dispatchedQty: number; receivedQty: number; variant: { sku: string; product: { name: string } } }>;
  createdAt: string;
  dispatchedAt: string | null;
}

export default function InventoryPage() {
  const { me, can } = useAuth();
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [tab, setTab] = React.useState('balances');
  const [page, setPage] = React.useState(1);

  React.useEffect(() => {
    const selectRequestedTab = (requested?: string | null) => {
      const value = requested ?? new URLSearchParams(window.location.search).get('tab');
      if (value === 'transfers' || value === 'movements' || value === 'balances') setTab(value);
    };
    const onInventoryNavigation = (event: Event) => {
      const value = (event as CustomEvent<string>).detail;
      selectRequestedTab(value);
    };
    selectRequestedTab();
    window.addEventListener('tasnim:inventory-tab', onInventoryNavigation);
    return () => window.removeEventListener('tasnim:inventory-tab', onInventoryNavigation);
  }, []);
  const [search, setSearch] = React.useState('');
  const [debounced, setDebounced] = React.useState('');
  const [lowStock, setLowStock] = React.useState(false);
  const [expandedProducts, setExpandedProducts] = React.useState<Set<string>>(() => new Set());
  const [error, setError] = React.useState<string | null>(null);

  const [adjustRow, setAdjustRow] = React.useState<BalanceRow | null>(null);
  const [adjustForm, setAdjustForm] = React.useState({ direction: 'IN', quantity: 1, reason: 'COUNT_CORRECTION', note: '' });
  const [transferOpen, setTransferOpen] = React.useState(false);
  const [transferLines, setTransferLines] = React.useState<Array<{ variantId: string; sku: string; name: string; quantity: number }>>([]);
  const [transferPick, setTransferPick] = React.useState(false);
  const [transferTo, setTransferTo] = React.useState('');
  const [transferNotes, setTransferNotes] = React.useState('');
  const [receiveTransfer, setReceiveTransfer] = React.useState<Transfer | null>(null);
  const [receiveQty, setReceiveQty] = React.useState<Record<string, number>>({});

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const summaryQuery = useQuery({
    queryKey: ['inventory-summary', me?.activeStoreId],
    queryFn: () => api.get<Summary>('/inventory/summary'),
    enabled: Boolean(me?.activeStoreId),
  });

  const balancesQuery = useQuery({
    queryKey: ['inventory', me?.activeStoreId, page, debounced, lowStock],
    queryFn: () =>
      api.page<InventoryProductRow>('/inventory/products', {
        page,
        pageSize: 20,
        search: debounced || undefined,
        lowStockOnly: lowStock ? 'true' : undefined,
      }),
    enabled: Boolean(me?.activeStoreId) && tab === 'balances',
  });

  const movementsQuery = useQuery({
    queryKey: ['inventory-movements', me?.activeStoreId, page, debounced],
    queryFn: () =>
      api.page<Movement>('/inventory/movements', { page, pageSize: 25, search: debounced || undefined }),
    enabled: Boolean(me?.activeStoreId) && tab === 'movements',
  });

  const transfersQuery = useQuery({
    queryKey: ['transfers', me?.activeStoreId],
    queryFn: () => api.page<Transfer>('/transfers', { pageSize: 50, direction: 'all' }),
    enabled: Boolean(me?.activeStoreId) && tab === 'transfers',
  });

  const invalidateInventory = React.useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['inventory'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory-movements'] }),
      queryClient.invalidateQueries({ queryKey: ['transfers'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  }, [queryClient]);

  const adjustMutation = useMutation({
    mutationFn: () =>
      api.post('/stock-adjustments', {
        reason: adjustForm.reason,
        note: adjustForm.note || undefined,
        items: [
          {
            variantId: adjustRow!.variantId,
            direction: adjustForm.direction,
            quantity: adjustForm.quantity,
            note: adjustForm.note || undefined,
          },
        ],
      }),
    onSuccess: async () => {
      push('Stock adjusted', 'success');
      setAdjustRow(null);
      setAdjustForm({ direction: 'IN', quantity: 1, reason: 'COUNT_CORRECTION', note: '' });
      await invalidateInventory();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const transferMutation = useMutation({
    mutationFn: () =>
      api.post('/transfers', {
        toStoreId: transferTo,
        notes: transferNotes || undefined,
        items: transferLines.map((line) => ({ variantId: line.variantId, quantity: line.quantity })),
      }),
    onSuccess: async () => {
      push('Transfer draft created', 'success');
      setTransferOpen(false);
      setTransferLines([]);
      setTransferNotes('');
      await invalidateInventory();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const dispatchTransfer = useMutation({
    mutationFn: (id: string) => api.post(`/transfers/${id}/dispatch`, {}),
    onSuccess: async () => {
      push('Transfer dispatched', 'success');
      await invalidateInventory();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const receiveMutation = useMutation({
    mutationFn: () =>
      api.post(`/transfers/${receiveTransfer!.id}/receive`, {
        items: receiveTransfer!.items.map((item) => ({
          transferItemId: item.id,
          receivedQty: receiveQty[item.id] ?? item.dispatchedQty - item.receivedQty,
        })),
      }),
    onSuccess: async () => {
      push('Transfer received', 'success');
      setReceiveTransfer(null);
      await invalidateInventory();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const summary = summaryQuery.data;
  const rows = balancesQuery.data?.items ?? [];
  const movements = movementsQuery.data?.items ?? [];
  const transfers = transfersQuery.data?.items ?? [];
  const otherStores = (me?.stores ?? []).filter((store) => store.id !== me?.activeStoreId);

  return (
    <div>
      <PageHeader
        title="Inventory"
        subtitle="Physical, reserved, in-transit and courier-held stock for the active store"
        actions={
          <>
            {can('inventory.transfer') ? (
              <Button variant="outline" size="sm" onClick={() => setTransferOpen(true)}>
                <ArrowLeftRight className="h-4 w-4" /> New transfer
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
        <MiniStat label="On hand" value={summary?.onHand} />
        <MiniStat label="Reserved" value={summary?.reserved} />
        <MiniStat label="Available" value={summary?.available} highlight />
        <MiniStat label="With courier" value={summary?.withCourier} />
        <MiniStat label="In transit out" value={summary?.inTransitOut} />
        <MiniStat label="Awaiting inspection" value={summary?.awaitingInspection} />
        <MiniStat label="Damaged" value={summary?.damaged} />
      </div>

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          tabs={[
            { value: 'balances', label: 'Balances' },
            { value: 'movements', label: 'Movements' },
            { value: 'transfers', label: 'Transfers' },
          ]}
          value={tab}
          onChange={(value) => {
            setTab(value);
            setPage(1);
          }}
        />
        {tab !== 'transfers' ? (
          <div className="flex gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Product, SKU…" className="pl-9" />
            </div>
            {tab === 'balances' ? (
              <Button variant={lowStock ? 'default' : 'outline'} size="sm" onClick={() => setLowStock((value) => !value)}>
                Low stock
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      <InlineError message={error} />

      {tab === 'balances' ? (
        <Card className="mt-2">
          {balancesQuery.isLoading ? (
            <TableSkeleton rows={6} cols={6} />
          ) : rows.length === 0 ? (
            <EmptyState title="No stock rows" description="Receive a purchase, transfer stock in, or create an adjustment." icon={<Boxes className="h-5 w-5" />} />
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="data-table inventory-table">
                  <thead><tr><th className="w-10"><span className="sr-only">Expand</span></th><th>Product</th><th className="text-right">Physical</th><th className="text-right">Reserved</th><th className="text-right">Available</th><th className="text-right">Courier custody</th><th className="text-right">In transit</th><th className="text-right">Damaged</th><th className="text-right">Actions</th></tr></thead>
                  <tbody>
                    {rows.map((product) => {
                      const expanded = expandedProducts.has(product.productId);
                      const toggle = () => setExpandedProducts((current) => { const next = new Set(current); expanded ? next.delete(product.productId) : next.add(product.productId); return next; });
                      return <React.Fragment key={product.productId}>
                        <tr className="inventory-parent-row">
                          <td><button type="button" aria-label={`${expanded ? 'Collapse' : 'Expand'} ${product.productName}`} aria-expanded={expanded} onClick={toggle} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent">{expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button></td>
                          <td><div className="flex items-center gap-3"><div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-secondary">{product.image ? <img src={product.image} alt="" className="h-full w-full object-cover" /> : <Boxes className="m-3 h-4 w-4 text-muted-foreground" />}</div><div className="min-w-0"><p className="font-medium">{product.productName}</p><p className="font-mono text-xs text-muted-foreground">{product.baseSku} · {product.variantCount} variants</p><p className="text-[11px] text-muted-foreground">Totals aggregate active variants</p></div></div></td>
                          <td className="num text-right">{product.totals.onHand}</td><td className="num text-right">{product.totals.reserved}</td>
                          <td className="num text-right font-semibold"><StockValue value={product.totals.available} /></td>
                          <td className="num text-right">{product.totals.withCourier}</td><td className="num text-right">{product.totals.inTransitOut}</td><td className="num text-right">{product.totals.damaged}</td>
                          <td className="text-right">{can('inventory.adjust') ? <span className="text-xs text-muted-foreground">Per variant</span> : '—'}</td>
                        </tr>
                        {expanded ? <tr><td colSpan={9} className="!p-0"><div className="variant-panel border-y bg-secondary/35 pl-10"><div className="overflow-x-auto"><table className="data-table child-table"><thead><tr><th>Variant</th><th className="text-right">Physical</th><th className="text-right">Reserved</th><th className="text-right">Available</th><th className="text-right">Courier</th><th className="text-right">In transit</th><th className="text-right">Damaged</th><th className="text-right">Awaiting inspection</th><th className="text-right">Action</th></tr></thead><tbody>{product.variants.map((variant) => <tr key={variant.variantId}><td><p className="font-medium">{variant.attributes.map((attribute) => attribute.value).join(' / ') || 'Default variant'}</p><p className="font-mono text-xs text-muted-foreground">{variant.sku}</p></td><td className="num text-right">{variant.onHand}</td><td className="num text-right">{variant.reserved}</td><td className="num text-right font-semibold"><StockValue value={variant.available} /></td><td className="num text-right">{variant.withCourier}</td><td className="num text-right">{variant.inTransitOut}</td><td className="num text-right">{variant.damaged}</td><td className="num text-right">{variant.awaitingInspection}</td><td className="text-right">{can('inventory.adjust') ? <Button size="iconSm" variant="ghost" onClick={() => setAdjustRow({ variantId: variant.variantId, sku: variant.sku, productName: product.productName })} aria-label={`Adjust ${variant.sku}`}><SlidersHorizontal className="h-4 w-4" /></Button> : '—'}</td></tr>)}</tbody></table></div></div></td></tr> : null}
                      </React.Fragment>;
                    })}
                  </tbody>
                </table>
              </div>
              <div className="space-y-2 p-3 md:hidden">
                {rows.map((product) => {
                  const expanded = expandedProducts.has(product.productId);
                  return <article key={product.productId} className="overflow-hidden rounded-xl border bg-card"><div className="flex items-start gap-2 p-3"><button type="button" aria-label={`${expanded ? 'Collapse' : 'Expand'} ${product.productName}`} aria-expanded={expanded} onClick={() => setExpandedProducts((current) => { const next = new Set(current); expanded ? next.delete(product.productId) : next.add(product.productId); return next; })} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent">{expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button><div className="min-w-0 flex-1"><p className="truncate font-medium">{product.productName}</p><p className="font-mono text-xs text-muted-foreground">{product.baseSku} · {product.variantCount} variants</p><div className="mt-2 grid grid-cols-3 gap-2 text-xs"><StockMetric label="Physical" value={product.totals.onHand} /><StockMetric label="Reserved" value={product.totals.reserved} /><StockMetric label="Available" value={product.totals.available} /></div><p className="mt-2 text-[11px] text-muted-foreground">Parent totals across variants · courier {product.totals.withCourier} · damaged {product.totals.damaged}</p></div></div>{expanded ? <div className="variant-panel divide-y border-t bg-secondary/35">{product.variants.map((variant) => <div key={variant.variantId} className="p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="font-medium">{variant.attributes.map((attribute) => attribute.value).join(' / ') || 'Default variant'}</p><p className="font-mono text-xs text-muted-foreground">{variant.sku}</p></div>{can('inventory.adjust') ? <Button size="iconSm" variant="ghost" onClick={() => setAdjustRow({ variantId: variant.variantId, sku: variant.sku, productName: product.productName })} aria-label={`Adjust ${variant.sku}`}><SlidersHorizontal className="h-4 w-4" /></Button> : null}</div><div className="mt-2 grid grid-cols-3 gap-2 text-xs"><StockMetric label="Physical" value={variant.onHand} /><StockMetric label="Reserved" value={variant.reserved} /><StockMetric label="Available" value={variant.available} /></div><p className="mt-2 text-[11px] text-muted-foreground">Courier {variant.withCourier} · in transit {variant.inTransitOut} · damaged {variant.damaged} · awaiting inspection {variant.awaitingInspection}</p></div>)}</div> : null}</article>;
                })}
              </div>
            </>
          )}
          {balancesQuery.data ? (
            <Pagination page={balancesQuery.data.meta.page} totalPages={balancesQuery.data.meta.totalPages} total={balancesQuery.data.meta.total} onChange={setPage} />
          ) : null}
        </Card>
      ) : null}

      {tab === 'movements' ? (
        <Card className="mt-2">
          {movementsQuery.isLoading ? (
            <TableSkeleton rows={6} cols={5} />
          ) : movements.length === 0 ? (
            <EmptyState title="No movements" description="Stock movements appear here after purchases, sales, transfers and adjustments." />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Type</th>
                    <th>Product</th>
                    <th className="text-right">On hand change</th>
                    <th className="text-right">After</th>
                    <th className="hide-mobile">Reference</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((movement) => (
                    <tr key={movement.id}>
                      <td className="text-xs text-muted-foreground">{formatDate(movement.createdAt, true)}</td>
                      <td>
                        <Badge variant="outline">{titleCase(movement.type)}</Badge>
                      </td>
                      <td>
                        <p className="text-sm">{movement.variant.product.name}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">{movement.variant.sku}</p>
                      </td>
                      <td className={`num text-right ${movement.onHandDelta < 0 ? 'text-destructive' : 'text-emerald-700'}`}>
                        {movement.onHandDelta > 0 ? '+' : ''}
                        {movement.onHandDelta}
                      </td>
                      <td className="num text-right">{movement.onHandAfter}</td>
                      <td className="hide-mobile text-xs text-muted-foreground">
                        {movement.referenceType ?? '—'}
                        {movement.note ? ` · ${movement.note}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {movementsQuery.data ? (
            <Pagination page={movementsQuery.data.meta.page} totalPages={movementsQuery.data.meta.totalPages} total={movementsQuery.data.meta.total} onChange={setPage} />
          ) : null}
        </Card>
      ) : null}

      {tab === 'transfers' ? (
        <div className="mt-2 space-y-3">
          {transfersQuery.isLoading ? (
            <Card><TableSkeleton rows={4} cols={4} /></Card>
          ) : transfers.length === 0 ? (
            <Card>
              <EmptyState
                title="No transfers"
                description="Move stock between the physical store and the online warehouse."
                icon={<ArrowLeftRight className="h-5 w-5" />}
                action={can('inventory.transfer') ? <Button size="sm" onClick={() => setTransferOpen(true)}>New transfer</Button> : undefined}
              />
            </Card>
          ) : (
            transfers.map((transfer) => {
              const inbound = transfer.toStore.code === me?.stores.find((store) => store.id === me.activeStoreId)?.code;
              const remaining = transfer.items.reduce((sum, item) => sum + (item.dispatchedQty - item.receivedQty), 0);
              return (
                <Card key={transfer.id}>
                  <CardHeader className="flex-row items-center justify-between">
                    <div>
                      <CardTitle>{transfer.reference}</CardTitle>
                      <p className="text-xs text-muted-foreground">
                        {transfer.fromStore.code} → {transfer.toStore.code} · {formatDate(transfer.createdAt)}
                      </p>
                    </div>
                    <StatusBadge status={transfer.status} />
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1 text-xs text-muted-foreground">
                      {transfer.items.map((item) => (
                        <p key={item.id}>
                          {item.variant.product.name} · {item.variant.sku} · {item.receivedQty}/{item.dispatchedQty} received
                        </p>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      {transfer.status === 'DRAFT' && can('inventory.transfer') ? (
                        <Button size="sm" loading={dispatchTransfer.isPending} onClick={() => dispatchTransfer.mutate(transfer.id)}>
                          <Truck className="h-4 w-4" /> Dispatch
                        </Button>
                      ) : null}
                      {inbound && ['DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(transfer.status) && can('inventory.transfer') ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setReceiveTransfer(transfer);
                            setReceiveQty(
                              Object.fromEntries(transfer.items.map((item) => [item.id, item.dispatchedQty - item.receivedQty])),
                            );
                          }}
                        >
                          Receive ({remaining})
                        </Button>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      ) : null}

      <Dialog open={Boolean(adjustRow)} onOpenChange={(open) => !open && setAdjustRow(null)}>
        <DialogContent title="Adjust stock" description={adjustRow ? `${adjustRow.productName} · ${adjustRow.sku}` : ''}>
          <div className="space-y-3">
            <Field label="Direction">
              <Select value={adjustForm.direction} onChange={(event) => setAdjustForm({ ...adjustForm, direction: event.target.value })}>
                <option value="IN">Increase (found, correction)</option>
                <option value="OUT">Decrease (damage, loss, sample)</option>
              </Select>
            </Field>
            <Field label="Quantity">
              <Input
                type="number"
                min={1}
                value={adjustForm.quantity}
                onChange={(event) => setAdjustForm({ ...adjustForm, quantity: Math.max(1, Number(event.target.value) || 1) })}
              />
            </Field>
            <Field label="Reason">
              <Select value={adjustForm.reason} onChange={(event) => setAdjustForm({ ...adjustForm, reason: event.target.value })}>
                {['COUNT_CORRECTION', 'DAMAGE', 'LOSS', 'FOUND', 'SAMPLE', 'OTHER'].map((reason) => (
                  <option key={reason} value={reason}>
                    {titleCase(reason)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Note">
              <Textarea value={adjustForm.note} onChange={(event) => setAdjustForm({ ...adjustForm, note: event.target.value })} />
            </Field>
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAdjustRow(null)}>
                Cancel
              </Button>
              <Button loading={adjustMutation.isPending} onClick={() => adjustMutation.mutate()}>
                Save adjustment
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent title="New stock transfer" description="Stock is reserved from the source on dispatch and enters the destination only on receipt." className="max-w-2xl">
          <div className="space-y-3">
            <Field label="Destination store">
              <Select value={transferTo} onChange={(event) => setTransferTo(event.target.value)}>
                <option value="">Select store…</option>
                {otherStores.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name} ({store.code})
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="button" variant="outline" size="sm" onClick={() => setTransferPick(true)}>
              <Plus className="h-4 w-4" /> Add variants
            </Button>
            <div className="space-y-2">
              {transferLines.map((line) => (
                <div key={line.variantId} className="flex items-center gap-2 rounded-lg border p-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{line.name}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{line.sku}</p>
                  </div>
                  <Input
                    type="number"
                    min={1}
                    className="h-8 w-16"
                    value={line.quantity}
                    onChange={(event) =>
                      setTransferLines((current) =>
                        current.map((entry) =>
                          entry.variantId === line.variantId ? { ...entry, quantity: Math.max(1, Number(event.target.value) || 1) } : entry,
                        ),
                      )
                    }
                  />
                  <Button size="iconSm" variant="ghost" onClick={() => setTransferLines((current) => current.filter((entry) => entry.variantId !== line.variantId))}>
                    ×
                  </Button>
                </div>
              ))}
            </div>
            <Field label="Notes">
              <Textarea value={transferNotes} onChange={(event) => setTransferNotes(event.target.value)} />
            </Field>
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setTransferOpen(false)}>
                Cancel
              </Button>
              <Button
                loading={transferMutation.isPending}
                disabled={!transferTo || transferLines.length === 0}
                onClick={() => transferMutation.mutate()}
              >
                Create draft
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(receiveTransfer)} onOpenChange={(open) => !open && setReceiveTransfer(null)}>
        <DialogContent title="Receive transfer" description="Enter what physically arrived. Short receipts need discrepancy permission.">
          <div className="space-y-2">
            {receiveTransfer?.items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg border p-2">
                <div>
                  <p className="text-xs font-medium">{item.variant.product.name}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">{item.variant.sku}</p>
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span>of {item.dispatchedQty - item.receivedQty}</span>
                  <Input
                    type="number"
                    min={0}
                    max={item.dispatchedQty - item.receivedQty}
                    className="h-8 w-16"
                    value={receiveQty[item.id] ?? 0}
                    onChange={(event) =>
                      setReceiveQty((current) => ({
                        ...current,
                        [item.id]: Math.max(0, Math.min(item.dispatchedQty - item.receivedQty, Number(event.target.value) || 0)),
                      }))
                    }
                  />
                </div>
              </div>
            ))}
          </div>
          <InlineError message={error} />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReceiveTransfer(null)}>
              Cancel
            </Button>
            <Button loading={receiveMutation.isPending} onClick={() => receiveMutation.mutate()}>
              Receive
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ProductPicker
        open={transferPick}
        onClose={() => setTransferPick(false)}
        onAdd={(variant: PickerVariant, quantity: number) => {
          setTransferLines((current) =>
            current.some((line) => line.variantId === variant.variantId)
              ? current
              : [...current, { variantId: variant.variantId, sku: variant.sku, name: variant.productName, quantity }],
          );
          setTransferPick(false);
        }}
      />
    </div>
  );
}

function StockValue({ value }: { value: number }) {
  const state = value === 0 ? 'Zero stock' : value <= 3 ? 'Low stock' : 'In stock';
  return <span className={value === 0 ? 'text-destructive' : value <= 3 ? 'text-amber-700' : 'text-emerald-700'} title={state}><span>{value}</span><span className="ml-1 text-[10px] font-medium">{state}</span></span>;
}

function StockMetric({ label, value }: { label: string; value: number }) {
  return <div className="rounded-lg bg-background/80 px-2 py-1.5"><p className="text-[10px] text-muted-foreground">{label}</p><p className="num font-semibold"><StockValue value={value} /></p></div>;
}

function MiniStat({ label, value, highlight }: { label: string; value: number | undefined; highlight?: boolean }) {
  return (
    <Card className="p-3">
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`num mt-1 text-lg font-semibold ${highlight ? 'text-primary' : ''}`}>{formatNumber(value ?? 0)}</p>
    </Card>
  );
}
